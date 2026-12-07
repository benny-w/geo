/* Pattern phases stay attached to world geometry as visible clipping changes. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { canvasFixture } from './helpers/app-fixture.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { objectBasePaths } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
const { drawEquations } = await import(moduleUrl('src/canvas/rendering/curves.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { toWorld } = await import(moduleUrl('src/canvas/view.ts'))
const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
function close(a, b) { assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`) }
function object(source, lineStyle) {
  const document = createDocument(source)
  assert.deepEqual(document.result.errors, [])
  return { ...document.result.graphs[0], attributes: { ...defaultAttributes, labelVisible: false, lineStyle } }
}
function strokes(items, currentView) {
  const ctx = canvasFixture().canvas.getContext(), marks = []
  let start, dash
  ctx.setLineDash = value => { dash = value }
  ctx.moveTo = (x, y) => { start = toWorld({ x, y }, currentView) }
  ctx.stroke = () => marks.push({ start, offset: ctx.lineDashOffset, dash })
  drawEquations(ctx, currentView, items)
  return marks
}

test('clipped lines, rays, segments, and degenerate conics keep their painted phase during pan', () => {
  for (const lineStyle of ['dotted', 'dashed']) for (const rotation of [0, 0.43]) for (const source of [
    'Graph("y=0")', 'Graph("x=0")', 'Graph("y=0.7*x+1")',
    'Ray((-30,0),(1,0))', 'Ray((30,0),(-1,0))',
    'Segment((-30,0),(30,0))', 'Segment((30,0),(-30,0))',
    'Graph("y^2=1")', 'Graph("x*y=0")',
  ]) {
    const item = object(source, lineStyle)
    const phases = [view.center, { x: 1.17, y: 0.83 }, { x: -0.56, y: -0.37 }].map(center => {
      const current = { ...view, rotation, center }
      const paths = objectBasePaths(item.equation, current, item.attributes)
      return strokes([item], current).map((mark, i) => {
        const [a, b] = paths[i].points
        const length = Math.hypot(b.x - a.x, b.y - a.y)
        // Phase extrapolated to the perpendicular foot of the world origin.
        return mark.offset - (mark.start.x * (b.x - a.x) + mark.start.y * (b.y - a.y)) / length * view.scale
      })
    })
    phases.slice(1).forEach(values => values.forEach((value, i) => close(value, phases[0][i])))
  }
})

test('overlap splitting preserves world dash phases when a full line is panned', () => {
  const items = [object('Line((0,0),(1,0))', 'dashed'), object('Segment((-1,0),(1,0))', 'dotted')]
  items[1].attributes.color = '#c74440'
  for (const center of [view.center, { x: 1.13, y: 0.27 }]) {
    const marks = strokes(items, { ...view, center })
    // Every dashed run retains the line's world-origin anchor.
    const dashed = marks.filter(mark => mark.dash[0] === 8)
    assert.equal(dashed.length, 3)
    for (const mark of dashed) {
      close(mark.offset, mark.start.x * view.scale)
    }
  }
})

test('parabola phase measures from its fixed vertex as its clipped start changes', () => {
  const item = object('Graph("y=x^2")', 'dashed')
  for (const center of [view.center, { x: 1.25, y: 0.8 }, { x: -10, y: 3 }]) {
    const current = { ...view, center }
    const [mark] = strokes([item], current)
    const [path] = objectBasePaths(item.equation, current, item.attributes)
    const x = path.start.x
    const length = x * Math.sqrt(1 + 4 * x * x) / 2 + Math.asinh(2 * x) / 4
    close(mark.offset, length * view.scale)
  }
})

test('hyperbola tessellation and phase agree at shared world points after panning', () => {
  const item = object('Graph("x^2-y^2=1")', 'dotted')
  const samples = [view.center, { x: 0.7, y: 1.1 }, { x: -0.8, y: -0.6 }].map(center => {
    const current = { ...view, center }
    const paths = objectBasePaths(item.equation, current, item.attributes)
    const marks = strokes([item], current)
    return paths.map((path, i) => {
      let distance = marks[i].offset
      return new Map(path.points.map((p, j) => {
        if (j) distance += Math.hypot(p.x - path.points[j - 1].x, p.y - path.points[j - 1].y) * view.scale
        return [JSON.stringify(p), distance]
      }))
    })
  })
  for (const sample of samples.slice(1)) sample.forEach((branch, i) => {
    let shared = 0
    for (const [point, distance] of branch) if (samples[0][i].has(point)) {
      close(distance, samples[0][i].get(point)); shared++
    }
    assert.ok(shared > 10, 'shared visible vertices retain exactly the same tessellation')
  })
})

test('closed ellipses and arcs retain their intrinsic pattern starts during pan', () => {
  for (const source of ['Circle((0,0),2)', 'Graph("x^2+2*y^2=4")', 'Arc((1,0),(0,1),(-1,0))']) {
    const item = object(source, 'dotted')
    const panned = { ...view, center: { x: 1.23, y: -0.47 } }
    assert.deepEqual(objectBasePaths(item.equation, view), objectBasePaths(item.equation, panned))
    assert.equal(strokes([item], view)[0].offset, strokes([item], panned)[0].offset)
  }
})
