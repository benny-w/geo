/*
 * Connects text editing and presentation without evaluating source.
 * createEditor() binds source/history events and owns cleanup; updatePosition()
 * refreshes the cursor label; render() presents results and diagnostics; syncScroll()
 * aligns annotations; updateSelection() reveals a changed caret using selectionKey();
 * toggleEditor() collapses or restores the panel; bindEditorResize() owns its adjustable edge.
 * setSource() preserves selection and scrolling, using translate() to adjust offsets;
 * selectRows() highlights rows and reveals changed selections; setAttributes() delegates appearance;
 * keepEmptyLine() retains an editable final row; emitSourceChange() submits edits;
 * dispose() removes listeners, observers, and annotations. The source getter reads text.
 */
import type { ObjectAttributes } from '../../presentation/attributes'
import { diagnosticLabel } from '../../errors'
import type { SourceEdit } from '../../document/input-history'
import type { ProgramResult } from '../../language/types'
import { createAnnotations, type RowSelectionMode } from './annotations'
export type { RowSelectionMode } from './annotations'
import { getSettings } from '../../settings/model'
import { bindSuggestions } from './suggestions'
import { cursorPosition } from './position'
import { revealCaret } from './scrolling'
import { bindSelectionScrolling } from './selection-scrolling'
import { bindEditorResize } from './resize'
import { toggleComments } from './comments'
import { createEditGrouping, type TextInput } from './edit-grouping'

// The editor emits source text and presents results supplied by the application.
export function createEditor(panel: HTMLElement, onSourceChange: (source: string, edit?: SourceEdit, historyGroup?: object) => void, onToggleVisibility: (row: number) => void, onHistory?: (direction: -1 | 1) => void, onAttributes?: (row: number, button: HTMLButtonElement) => void, onSelectRow?: (row: number, mode: RowSelectionMode) => void) {
  const input = panel.querySelector<HTMLTextAreaElement>('textarea')!
  const scroller = panel.querySelector<HTMLElement>('.editor-input-scroll')!
  const size = panel.querySelector<HTMLElement>('.editor-input-size')!
  const completionLayer = panel.querySelector<HTMLElement>('.editor-completions')!
  const errors = panel.querySelector<HTMLElement>('[role="status"]')!
  const content = panel.querySelector<HTMLElement>('.editor-content')!
  const position = panel.querySelector<HTMLOutputElement>('.editor-position')!
  const toggle = panel.querySelector<HTMLButtonElement>('.editor-toggle')!
  const annotations = createAnnotations(panel, onToggleVisibility, onAttributes, onSelectRow)
  const events = new AbortController()
  const options = { signal: events.signal }
  bindSelectionScrolling(input, scroller, size, events.signal)
  let pendingEdit: SourceEdit | undefined
  let pendingInput: TextInput | undefined
  const grouping = createEditGrouping()
  let emitting = false
  let compositionGroup: object | undefined
  let composing = false
  let lastSelection = ''
  let selectedRows = new Set<number>()
  let completions: ReadonlyMap<number, string> = new Map()
  let renderedSource = ''
  const syncScroll = () => {
    scroller.style.setProperty('--editor-viewport-width', `${scroller.clientWidth}px`)
    scroller.style.setProperty('--editor-scroll-left', `${scroller.scrollLeft}px`)
    annotations.syncScroll(scroller, size)
  }
  const resize = bindEditorResize(panel)

  function keepEmptyLine() {
    if (input.value && !input.value.endsWith('\n')) {
      input.setRangeText('\n', input.value.length, input.value.length, 'preserve')
    }
  }
  keepEmptyLine()

  function selectionKey() {
    return `${input.selectionStart}:${input.selectionEnd}:${input.selectionDirection}:${input.value}`
  }

  function updateSelection(force = false) {
    updatePosition()
    const selection = selectionKey()
    if (panel.ownerDocument.activeElement !== input || (!force && selection === lastSelection)) return
    lastSelection = selection
    revealCaret(input, scroller, size)
    syncScroll()
  }

  function updatePosition() {
    const offset = input.selectionDirection === 'backward' ? input.selectionStart : input.selectionEnd
    const { row, column } = cursorPosition(input.value, offset)
    position.textContent = `Ln ${row}, Col ${column}`
  }

  function render(program: ProgramResult, attributes: ReadonlyMap<number, ObjectAttributes>) {
    completions = program.completions
    renderedSource = input.value
    const rows = panel.ownerDocument.createDocumentFragment()
    input.value.split('\n').forEach((text, index) => {
      const row = panel.ownerDocument.createElement('div')
      row.className = 'editor-completion-row'
      const source = panel.ownerDocument.createElement('span')
      source.className = 'editor-completion-source'
      source.textContent = text
      const suffix = panel.ownerDocument.createElement('span')
      suffix.textContent = completions.get(index + 1) ?? ''
      row.append(source, suffix)
      rows.append(row)
    })
    completionLayer.replaceChildren(rows)
    errors.textContent = program.errors.map(error => `Row ${error.row}: ${diagnosticLabel(error)}`).join('\n')
    input.setAttribute('aria-invalid', String(program.errors.length > 0))
    // Preserve a final empty row without adding anything to the editable source.
    size.textContent = `${input.value}\u200b`
    annotations.render(input.value.split('\n').length, program, attributes)
    updatePosition()
    syncScroll()
  }

  function toggleEditor() {
    resize.cancel()
    const collapsed = panel.classList.toggle('is-collapsed')
    content.hidden = collapsed
    toggle.textContent = collapsed ? '›' : '‹'
    toggle.setAttribute('aria-expanded', String(!collapsed))
    toggle.setAttribute('aria-label', collapsed ? 'Show editor' : 'Hide editor')
    toggle.title = collapsed ? 'Show editor' : 'Hide editor'
    annotations.hideTooltip()
    if (!collapsed) {
      input.focus({ preventScroll: true })
      syncScroll()
    }
  }

  panel.ownerDocument.addEventListener('keydown', event => {
    if (panel.ownerDocument.activeElement !== input || !onHistory || event.defaultPrevented || event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    if (key !== 'z' && key !== 'y') return
    event.preventDefault()
    grouping.reset()
    onHistory(key === 'y' || event.shiftKey ? 1 : -1)
  }, options)
  input.addEventListener('beforeinput', event => {
    pendingEdit = undefined
    pendingInput = undefined
    if (onHistory && (event.inputType === 'historyUndo' || event.inputType === 'historyRedo')) {
      event.preventDefault()
      grouping.reset()
      onHistory(event.inputType === 'historyUndo' ? -1 : 1)
      return
    }
    if (input.readOnly) { event.preventDefault(); return }
    pendingInput = { source: input.value, inputType: event.inputType, start: input.selectionStart, end: input.selectionEnd }
    if (event.cancelable && !event.isComposing &&
      (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph')) {
      const offset = input.selectionStart
      const atEnd = offset === input.value.length || input.value[offset] === '\n'
      const row = cursorPosition(input.value, offset).row
      const completion = renderedSource === input.value ? completions.get(row) : undefined
      if (offset === input.selectionEnd && atEnd && completion) {
        event.preventDefault()
        pendingInput = undefined
        grouping.reset()
        input.setRangeText(`${completion}\n`, offset, offset, 'end')
        onSourceChange(input.value, { start: offset, end: offset })
        updateSelection(true)
        return
      }
    }
    let start = input.selectionStart
    let end = input.selectionEnd
    if (start === end && event.inputType.startsWith('delete')) {
      if (event.inputType === 'deleteContentBackward') start = Math.max(0, start - 1)
      else if (event.inputType === 'deleteContentForward') end = Math.min(input.value.length, end + 1)
      else return // Let source comparison locate word/line deletion ranges.
    }
    pendingEdit = { start, end }
  }, options)
  function emitSourceChange() {
    if (input.readOnly) { input.value = renderedSource; return }
    const edit = pendingEdit
    pendingEdit = undefined
    const group = compositionGroup ?? grouping.record(pendingInput, input.value, input.selectionEnd)
    pendingInput = undefined
    if (!composing) keepEmptyLine()
    emitting = true
    try { onSourceChange(input.value, edit, group) }
    finally { emitting = false }
    updateSelection(true)
  }
  input.addEventListener('input', emitSourceChange, options)
  input.addEventListener('compositionstart', () => {
    composing = true
    grouping.reset()
    compositionGroup = {}
  }, options)
  input.addEventListener('compositionend', () => {
    composing = false
    if (input.value && !input.value.endsWith('\n')) emitSourceChange()
    compositionGroup = undefined
    grouping.reset()
  }, options)
  scroller.addEventListener('scroll', syncScroll, options)
  function selectionChanged() {
    grouping.selectionChanged(input.selectionStart, input.selectionEnd)
    updateSelection()
  }
  for (const event of ['select', 'click', 'keyup']) input.addEventListener(event, selectionChanged, options)
  panel.ownerDocument.addEventListener('selectionchange', selectionChanged, options)
  for (const event of ['pointerdown', 'blur']) input.addEventListener(event, grouping.reset, options)
  window.addEventListener('blur', grouping.reset, options)
  toggle.addEventListener('click', toggleEditor, options)
  input.addEventListener('keydown', event => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) grouping.reset()
    if (input.readOnly || event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey) || event.key !== '/') return
    event.preventDefault()
    grouping.reset()
    const direction = input.selectionDirection
    const change = toggleComments(input.value, input.selectionStart, input.selectionEnd)
    input.value = change.source
    input.selectionStart = change.start
    input.selectionEnd = change.end
    input.selectionDirection = direction
    keepEmptyLine()
    pendingEdit = undefined
    pendingInput = undefined
    onSourceChange(input.value)
    updateSelection(true)
  }, options)
  const suggestions = bindSuggestions(input, panel.querySelector('.function-suggestions'), () => !input.readOnly && getSettings().editor.suggestions)
  const observer = new ResizeObserver(syncScroll)
  observer.observe(scroller)

  return {
    get source() { return input.value },
    render,
    setSource(source: string) {
      if (!emitting) grouping.reset()
      if (!composing && source && !source.endsWith('\n')) source += '\n'
      if (input.value === source) return
      const old = input.value
      const start = input.selectionStart
      const end = input.selectionEnd
      const direction = input.selectionDirection
      const top = scroller.scrollTop
      const left = scroller.scrollLeft
      let prefix = 0
      while (prefix < old.length && prefix < source.length && old[prefix] === source[prefix]) prefix++
      let suffix = 0
      while (suffix < old.length - prefix && suffix < source.length - prefix &&
        old[old.length - suffix - 1] === source[source.length - suffix - 1]) suffix++
      const oldRows = old.split('\n'), newRows = source.split('\n')
      const translate = (offset: number) => {
        // Multiple restricted literals may change around an unchanged row being typed.
        if (oldRows.length === newRows.length) {
          const before = old.slice(0, offset).split('\n'), row = before.length - 1
          if (oldRows[row] === newRows[row]) return newRows.slice(0, row).reduce((sum, text) => sum + text.length + 1, 0) + before[row].length
        }
        return offset <= prefix ? offset : offset >= old.length - suffix ? offset + source.length - old.length : source.length - suffix
      }
      input.value = source
      input.selectionStart = translate(start)
      input.selectionEnd = translate(end)
      input.selectionDirection = direction
      // Programmatic source updates (including point dragging) preserve scrolling.
      lastSelection = selectionKey()
      scroller.scrollTop = top
      scroller.scrollLeft = left
    },
    refreshSuggestions: suggestions.refresh,
    setAttributes: annotations.setAttributes,
    selectRows(rows: number[]) {
      const next = new Set(rows)
      const changed = next.size !== selectedRows.size || rows.some(row => !selectedRows.has(row))
      selectedRows = next
      annotations.selectRows(rows)
      if (changed) annotations.revealRows(scroller, size, rows)
    },
    dispose() {
      events.abort()
      suggestions.dispose()
      observer.disconnect()
      resize.dispose()
      annotations.dispose()
    },
  }
}
