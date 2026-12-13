/* Bounds native horizontal autoscroll while dragging a selection within one row. */
import { editorSpacing } from './scrolling'

export function bindSelectionScrolling(input: HTMLTextAreaElement, scroller: HTMLElement, size: HTMLElement, signal: AbortSignal) {
  const doc = input.ownerDocument
  const options = { signal }
  let pointer: number | undefined
  let anchor = input.selectionStart

  function constrainScroll() {
    if (pointer === undefined || !size.firstChild || !scroller.clientWidth) return
    const { value, selectionStart, selectionEnd } = input
    if (selectionStart === selectionEnd) anchor = selectionStart
    const start = selectionStart === 0 ? 0 : value.lastIndexOf('\n', selectionStart - 1) + 1
    const newline = value.indexOf('\n', selectionStart)
    const end = newline === -1 ? value.length : newline
    if (selectionEnd > end) return
    const range = doc.createRange()
    range.setStart(size.firstChild, start)
    range.setEnd(size.firstChild, end)
    const limit = Math.max(0, range.getBoundingClientRect().width + editorSpacing.scrollAllowance - scroller.clientWidth)
    if (scroller.scrollLeft > limit) scroller.scrollLeft = limit
  }

  input.addEventListener('pointerdown', event => {
    if (event.button === 0 && event.isPrimary !== false && event.pointerType !== 'touch') {
      pointer = event.pointerId
      anchor = input.selectionDirection === 'backward' ? input.selectionEnd : input.selectionStart
    }
  }, options)
  for (const event of ['pointerup', 'pointercancel'] as const) doc.addEventListener(event, event => {
    if (event.pointerId !== pointer) return
    constrainScroll()
    pointer = undefined
  }, options)
  const stop = () => { pointer = undefined }
  input.addEventListener('blur', stop, options)
  window.addEventListener('blur', stop, options)
  scroller.addEventListener('scroll', constrainScroll, options)
  input.addEventListener('select', constrainScroll, options)
  doc.addEventListener('selectionchange', constrainScroll, options)
  // Native mouse selections can report direction "none" even when dragged left.
  return () => pointer !== undefined && input.selectionDirection === 'none'
    ? input.selectionEnd === anchor ? input.selectionStart : input.selectionEnd : undefined
}
