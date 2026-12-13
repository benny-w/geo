/* Sticky-note content and world-space anchors, independent of browser rendering. */
import type { Point } from '../geometry/types'

export interface CanvasComment {
  readonly id: string
  readonly text: string
  readonly color?: string
  readonly backgroundColor?: string
  readonly width?: number // CSS pixels; the anchor alone uses world coordinates.
  readonly height?: number // Body height in CSS pixels, including padding.
  readonly position: Readonly<Point>
  readonly minimized: boolean
}
export type CommentChange = Partial<Pick<CanvasComment, 'text' | 'width' | 'height' | 'position' | 'minimized' | 'color' | 'backgroundColor'>>
export const maxCommentLength = 10_000
export const defaultCommentWidth = 260
export const minCommentWidth = 180
export const maxCommentWidth = 1200
export const defaultCommentHeight = 132
export const minCommentHeight = 90
export const maxCommentHeight = 350

const validColor = (value: unknown) => value === undefined || typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

export function validCanvasComment(value: unknown): value is CanvasComment {
  if (!value || typeof value !== 'object') return false
  const comment = value as CanvasComment
  return typeof comment.id === 'string' && comment.id.length > 0 && comment.id.length <= 128 &&
    validColor(comment.color) && validColor(comment.backgroundColor) &&
    typeof comment.text === 'string' && comment.text.length <= maxCommentLength &&
    (comment.width === undefined || typeof comment.width === 'number' && Number.isFinite(comment.width) &&
      comment.width >= minCommentWidth && comment.width <= maxCommentWidth) &&
    (comment.height === undefined || typeof comment.height === 'number' && Number.isFinite(comment.height) &&
      comment.height >= minCommentHeight && comment.height <= maxCommentHeight) &&
    typeof comment.minimized === 'boolean' && !!comment.position &&
    typeof comment.position.x === 'number' && Number.isFinite(comment.position.x) &&
    typeof comment.position.y === 'number' && Number.isFinite(comment.position.y)
}
