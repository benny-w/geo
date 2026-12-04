/* Sticky-note content and world-space anchors, independent of browser rendering. */
import type { Point } from '../geometry/types'

export interface CanvasComment {
  readonly id: string
  readonly text: string
  readonly title?: string
  readonly width?: number // CSS pixels; the anchor alone uses world coordinates.
  readonly position: Readonly<Point>
  readonly minimized: boolean
}
export type CommentChange = Partial<Pick<CanvasComment, 'text' | 'title' | 'width' | 'position' | 'minimized'>>
export const maxCommentLength = 10_000
export const maxCommentTitleLength = 160
export const defaultCommentWidth = 260
export const minCommentWidth = 180
export const maxCommentWidth = 1200

export function validCanvasComment(value: unknown): value is CanvasComment {
  if (!value || typeof value !== 'object') return false
  const comment = value as CanvasComment
  return typeof comment.id === 'string' && comment.id.length > 0 && comment.id.length <= 128 &&
    typeof comment.text === 'string' && comment.text.length <= maxCommentLength &&
    (comment.title === undefined || typeof comment.title === 'string' && comment.title.length <= maxCommentTitleLength) &&
    (comment.width === undefined || typeof comment.width === 'number' && Number.isFinite(comment.width) &&
      comment.width >= minCommentWidth && comment.width <= maxCommentWidth) &&
    typeof comment.minimized === 'boolean' && !!comment.position &&
    typeof comment.position.x === 'number' && Number.isFinite(comment.position.x) &&
    typeof comment.position.y === 'number' && Number.isFinite(comment.position.y)
}
