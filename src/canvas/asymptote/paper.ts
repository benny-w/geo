/* Paper camera is in centimeters; the diagram has its own world-to-paper scale. */
import type { Point } from '../../geometry/types'
import type { ScreenPoint, View } from '../view'

export const paperSize = { width: 21.59, height: 27.94 }
export interface PaperCamera { scale: number; center: ScreenPoint }

export function createPaperCamera(view: View): PaperCamera {
  return { scale: Math.max(1, Math.min((view.width - 48) / paperSize.width, (view.height - 64) / paperSize.height)),
    center: { x: view.width / 2, y: view.height / 2 + 12 } }
}

export function paperDiagramView(view: View, camera: PaperCamera, unit: number, anchor: Point, position: Point = { x: 0, y: 0 }): View {
  const scale = camera.scale * unit
  const x = camera.center.x + position.x * camera.scale, y = camera.center.y - position.y * camera.scale
  return { width: view.width, height: view.height, scale, rotation: 0,
    center: { x: anchor.x + (view.width / 2 - x) / scale, y: anchor.y - (view.height / 2 - y) / scale } }
}

export function drawPaper(ctx: CanvasRenderingContext2D, camera: PaperCamera) {
  const { scale, center } = camera
  const left = center.x - paperSize.width * scale / 2, top = center.y - paperSize.height * scale / 2
  ctx.save()
  ctx.fillStyle = '#d3d6da'; ctx.fillRect(left + 3, top + 4, paperSize.width * scale, paperSize.height * scale)
  ctx.fillStyle = '#ffffff'; ctx.fillRect(left, top, paperSize.width * scale, paperSize.height * scale)
  // Computer Modern at an actual 10pt, with one-inch margins and 12pt leading.
  ctx.font = `${10 * 2.54 / 72 * scale}px "KaTeX_Main", serif`
  ctx.fillStyle = '#c8cbd0'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
  const words = ('Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ' +
    'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. ' +
    'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. ' +
    'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.').split(' ')
  const leading = 12 * 2.54 / 72 * scale, width = (paperSize.width - 5.08) * scale
  const bottom = top + (paperSize.height - 2.54) * scale
  let word = 0
  for (let y = top + 2.54 * scale + leading; y <= bottom; y += leading) {
    let line = words[word++ % words.length]
    while (ctx.measureText(`${line} ${words[word % words.length]}`).width <= width) line += ` ${words[word++ % words.length]}`
    ctx.fillText(line, left + 2.54 * scale, y)
  }
  ctx.restore()
}
