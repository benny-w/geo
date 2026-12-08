/* Routes note edits through the shared typing groups and document undo history. */
import { createEditGrouping, type TextInput } from '../edit-grouping'

export function bindCommentEditing(input: HTMLTextAreaElement, change: (text: string, group?: object) => void,
  history: (direction: -1 | 1) => void, signal: AbortSignal, colorInputs: readonly HTMLButtonElement[]) {
  const grouping = createEditGrouping(), doc = input.ownerDocument, options = { signal }
  let pendingInput: TextInput | undefined, compositionGroup: object | undefined
  const reset = () => { grouping.reset(); pendingInput = undefined }
  const navigate = (direction: -1 | 1) => { reset(); history(direction) }
  doc.addEventListener('keydown', event => {
    const focused = doc.activeElement === input || colorInputs.some(control => doc.activeElement === control)
    if (!focused || event.defaultPrevented || event.isComposing || compositionGroup ||
      !(event.ctrlKey || event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    if (key !== 'z' && key !== 'y') return
    event.preventDefault()
    navigate(key === 'y' || event.shiftKey ? 1 : -1)
  }, options)
  input.addEventListener('beforeinput', event => {
    pendingInput = undefined
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault(); navigate(event.inputType === 'historyUndo' ? -1 : 1); return
    }
    pendingInput = { source: input.value, inputType: event.inputType, start: input.selectionStart, end: input.selectionEnd }
  }, options)
  input.addEventListener('input', () => {
    const group = compositionGroup ?? grouping.record(pendingInput, input.value, input.selectionEnd)
    pendingInput = undefined
    change(input.value, group)
  }, options)
  input.addEventListener('compositionstart', () => { reset(); compositionGroup = {} }, options)
  input.addEventListener('compositionend', () => { compositionGroup = undefined; reset() }, options)
  const selectionChanged = () => {
    if (doc.activeElement === input) grouping.selectionChanged(input.selectionStart, input.selectionEnd)
  }
  for (const type of ['select', 'click', 'keyup']) input.addEventListener(type, selectionChanged, options)
  doc.addEventListener('selectionchange', selectionChanged, options)
  for (const type of ['pointerdown', 'blur']) input.addEventListener(type, reset, options)
  window.addEventListener('blur', reset, options)
  input.addEventListener('keydown', event => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) reset()
  }, options)
  return reset
}
