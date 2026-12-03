/*
 * annotationLeft() keeps tags after their source text and close to the right edge.
 * scrollFromWheel() forwards wheel gestures from tag overlays to the editor;
 * revealCaret() keeps the active row visible with one line of scroll clearance.
 */
import { cursorPosition } from './position'

export const editorSpacing = { annotationGap: 8, edge: 7, scrollAllowance: 24 } as const

export function annotationLeft(lineEnd: number, viewportWidth: number, tagWidth: number): number {
  return Math.max(lineEnd + editorSpacing.annotationGap,
    viewportWidth - tagWidth - editorSpacing.edge)
}

export function scrollFromWheel(scroller: HTMLElement, event: WheelEvent): boolean {
  const scale = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? scroller.clientHeight : 1
  const left = scroller.scrollLeft
  const top = scroller.scrollTop
  scroller.scrollLeft += scale * (event.deltaX + (event.shiftKey ? event.deltaY : 0))
  scroller.scrollTop += scale * (event.shiftKey ? 0 : event.deltaY)
  return scroller.scrollLeft !== left || scroller.scrollTop !== top
}

export function revealCaret(input: HTMLTextAreaElement, scroller: HTMLElement, size: HTMLElement) {
  if (!size.firstChild || !scroller.clientWidth || !scroller.clientHeight) return
  const offset = input.selectionDirection === 'backward' ? input.selectionStart : input.selectionEnd
  const { row, column } = cursorPosition(input.value, offset)
  const range = input.ownerDocument.createRange()
  range.setStart(size.firstChild, offset)
  range.collapse(true)
  const caret = range.getBoundingClientRect()
  const viewport = scroller.getBoundingClientRect()
  const right = viewport.left + scroller.clientWidth - editorSpacing.scrollAllowance
  if (column === 1) scroller.scrollLeft = 0
  else if (caret.height) {
    if (caret.right > right) scroller.scrollLeft += caret.right - right
    else if (caret.left < viewport.left) scroller.scrollLeft -= viewport.left - caret.left
  }
  // Collapsed ranges can be empty on blank rows and only measure glyph height.
  const lineHeight = parseFloat(getComputedStyle(size).lineHeight)
  const top = size.getBoundingClientRect().top + (row - 1) * lineHeight
  const bottom = top + lineHeight
  const margin = Math.min(lineHeight, Math.max(0, (scroller.clientHeight - lineHeight) / 2))
  if (bottom > viewport.top + scroller.clientHeight - margin) {
    scroller.scrollTop += bottom - viewport.top - scroller.clientHeight + margin
  } else if (top < viewport.top + margin) scroller.scrollTop -= viewport.top + margin - top
}
