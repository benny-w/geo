/* Embedded images and their world-space placement, independent of the browser. */
import type { Point } from '../geometry/types'

export interface CanvasImage {
  readonly id: string
  readonly source: string
  readonly name: string
  readonly center: Readonly<Point>
  readonly width: number
  readonly height: number
}
export type ImagePlacement = Pick<CanvasImage, 'center' | 'width' | 'height'>
export const imageFileTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp']
export const maxImageBytes = 5 * 1024 * 1024

export function validImagePlacement(image: ImagePlacement): boolean {
  return [image.center.x, image.center.y, image.width, image.height].every(Number.isFinite) && image.width > 0 && image.height > 0
}

export function validCanvasImage(value: unknown): value is CanvasImage {
  if (!value || typeof value !== 'object') return false
  const image = value as CanvasImage
  return typeof image.id === 'string' && image.id.length > 0 && image.id.length <= 128 &&
    typeof image.name === 'string' && image.name.length <= 256 &&
    typeof image.source === 'string' && image.source.length <= Math.ceil(maxImageBytes / 3) * 4 + 64 &&
    /^data:image\/(png|jpeg|webp|gif|avif|bmp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.source) &&
    !!image.center && typeof image.center.x === 'number' && typeof image.center.y === 'number' &&
    typeof image.width === 'number' && typeof image.height === 'number' && validImagePlacement(image)
}
