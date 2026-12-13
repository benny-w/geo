/* Owns sticky-note editing, math previews, pointer capture, and DOM cleanup. */
import type { Point } from '../../geometry/types'
import type { View } from '../../canvas/view'
import { toScreen } from '../../canvas/view'
import { keyboardDelta, nudgeWorldPoint } from '../../canvas/keyboard'
import { defaultCommentWidth, minCommentWidth, maxCommentWidth, defaultCommentHeight, minCommentHeight, maxCommentHeight, maxCommentLength,
  type CanvasComment, type CommentChange } from '../../document/comments'
import { bindCommentEditing } from './editing'
import { commentTextColor, createCommentColors } from './colors'
import type { RecentColors } from '../../presentation/recent-colors'
import { commentMarkup } from './math'

interface CommentActions {
  insert(position?: Point): string | undefined
  change(id: string, change: CommentChange, group?: object): void
  remove(id: string): void
  startDrag(): void
  updateDrag(id: string, change: CommentChange): void
  finishDrag(cancelled: boolean): void
  worldPoint(client: Point): Point
  focusCanvas(): void
  history(direction: -1 | 1): void
}

function resizedDimension(stored: number | undefined, fallback: number, delta: number, min: number, max: number) {
  const start = stored ?? fallback
  const size = Math.max(min, Math.min(max, start + delta))
  return size === start ? stored : size
}

function resizedComment(start: CanvasComment, dx: number, dy: number) {
  return {
    width: resizedDimension(start.width, defaultCommentWidth, dx, minCommentWidth, maxCommentWidth),
    height: resizedDimension(start.height, defaultCommentHeight, dy, minCommentHeight, maxCommentHeight),
  }
}

export function createCanvasComments(layer: HTMLElement | null, insert: HTMLButtonElement | null, colorPopup: HTMLElement | null, recent: RecentColors, actions: CommentActions, canvas?: HTMLCanvasElement) {
  const events = new AbortController()
  const notes = new Map<string, ReturnType<typeof createNote>>()
  let pendingEdit: string | undefined
  let cancelDrag: (() => void) | undefined
  let enabled = true
  let currentView: View | undefined
  const colorChooser = colorPopup?.querySelector('.attributes-color-controls')
    ? createCommentColors(colorPopup, recent, actions.change, actions.history, canvas) : undefined

  function createNote(comment: CanvasComment) {
    const doc = layer!.ownerDocument, noteEvents = new AbortController()
    const element = doc.createElement('section'), header = doc.createElement('div')
    element.className = 'canvas-comment'; element.setAttribute('aria-label', 'Note')
    header.className = 'comment-header'
    const handle = doc.createElement('button')
    handle.type = 'button'; handle.className = 'comment-handle'; handle.textContent = 'Note'
    handle.setAttribute('aria-label', 'Move note')
    const toggle = doc.createElement('button'), edit = doc.createElement('button'), remove = doc.createElement('button')
    for (const button of [toggle, edit, remove]) button.type = 'button'
    toggle.className = 'comment-toggle'; edit.className = 'comment-edit'; remove.className = 'comment-delete'
    remove.textContent = '×'; remove.setAttribute('aria-label', 'Delete note'); remove.dataset.tooltip = 'Delete note'
    const body = doc.createElement('div'), preview = doc.createElement('div'), input = doc.createElement('textarea')
    const resize = doc.createElement('button')
    resize.type = 'button'; resize.className = 'comment-resize'
    resize.setAttribute('aria-label', 'Resize note'); resize.dataset.tooltip = 'Drag or use arrow keys to resize'
    body.className = 'comment-body'; preview.className = 'comment-preview'; input.className = 'comment-input'
    input.setAttribute('aria-label', 'Note text'); input.setAttribute('placeholder', 'Note… ($…$ for LaTeX)')
    input.maxLength = maxCommentLength; input.spellcheck = false
    const background = doc.createElement('button')
    background.type = 'button'; background.className = 'comment-background-color'
    background.setAttribute('aria-label', 'Note background color')
    background.setAttribute('aria-expanded', 'false'); background.dataset.tooltip = 'Background color'
    header.append(handle, background, edit, toggle, remove); body.append(preview, input); element.append(header, body, resize)
    let current = comment, editing = false, rendered: string | undefined
    const on = (target: HTMLElement, type: string, listener: EventListener) => target.addEventListener(type, listener, { signal: noteEvents.signal })
    const resetGrouping = bindCommentEditing(input, (text, group) => actions.change(current.id, { text }, group),
      actions.history, noteEvents.signal, [background])

    function update(next: CanvasComment) {
      current = next
      for (const control of [handle, toggle, edit, remove, input, resize, background]) control.disabled = !enabled
      if (next.minimized) { editing = false; resetGrouping() }
      element.classList.toggle('minimized', next.minimized)
      body.hidden = next.minimized
      resize.hidden = next.minimized
      element.style.width = next.minimized || next.width === undefined ? '' : `${next.width}px`
      body.style.height = `${next.height ?? defaultCommentHeight}px`
      input.hidden = !editing; preview.hidden = editing
      if (input.value !== next.text) { resetGrouping(); input.value = next.text }
      element.style.setProperty('--comment-color', commentTextColor(next.backgroundColor ?? '#fff3ab'))
      element.style.setProperty('--comment-background', next.backgroundColor ?? '')
      background.style.setProperty('--color', next.backgroundColor ?? '#fff3ab')
      background.hidden = next.minimized
      if ((next.minimized || !enabled) && colorChooser?.contains(doc.activeElement)) actions.focusCanvas()
      colorChooser?.sync(next, !enabled)
      if (rendered !== next.text) {
        preview.innerHTML = commentMarkup(next.text)
        rendered = next.text
      }
      toggle.textContent = next.minimized ? '+' : '−'
      toggle.setAttribute('aria-label', next.minimized ? 'Open note' : 'Minimize note')
      toggle.setAttribute('aria-expanded', String(!next.minimized))
      toggle.dataset.tooltip = next.minimized ? 'Open note' : 'Minimize note'
      edit.hidden = next.minimized; edit.textContent = editing ? 'Done' : 'Edit'
      edit.setAttribute('aria-label', editing ? 'Finish editing note' : 'Edit note')
      handle.textContent = (next.minimized ? next.text.split('\n')[0].trim() : '') || 'Note'
    }
    function startEditing() {
      if (!enabled || current.minimized) return
      editing = true; resetGrouping(); update(current); input.focus()
    }
    function finishEditing() {
      editing = false; resetGrouping(); update(current); actions.focusCanvas()
    }
    on(edit, 'click', () => editing ? finishEditing() : startEditing())
    on(preview, 'dblclick', startEditing)
    on(toggle, 'click', () => { cancelDrag?.(); actions.change(current.id, { minimized: !current.minimized }) })
    on(remove, 'click', () => { cancelDrag?.(); actions.remove(current.id); actions.focusCanvas() })
    on(background, 'click', () => { resetGrouping(); colorChooser?.open(current, background) })
    const editKey = (event: Event) => {
      const key = event as KeyboardEvent
      if (key.key === 'Escape' || (key.ctrlKey || key.metaKey) && key.key === 'Enter') {
        key.preventDefault(); key.stopPropagation(); finishEditing()
      }
    }
    on(input, 'keydown', editKey)
    on(handle, 'keydown', event => {
      const key = event as KeyboardEvent
      if (key.key === 'Escape' && cancelDrag) { key.preventDefault(); key.stopPropagation(); cancelDrag(); return }
      const delta = keyboardDelta(key.key, key.shiftKey)
      if (!enabled || !currentView || !delta || key.isComposing || key.altKey || key.ctrlKey || key.metaKey) return
      key.preventDefault(); key.stopPropagation()
      actions.change(current.id, { position: nudgeWorldPoint(current.position, currentView, delta) })
    })
    on(resize, 'keydown', event => {
      const key = event as KeyboardEvent
      if (key.key === 'Escape' && cancelDrag) { key.preventDefault(); key.stopPropagation(); cancelDrag(); return }
      const delta = keyboardDelta(key.key, key.shiftKey)
      if (!enabled || !delta || key.isComposing || key.altKey || key.ctrlKey || key.metaKey) return
      key.preventDefault(); key.stopPropagation()
      actions.change(current.id, resizedComment(current, delta.x, delta.y))
    })
    function beginDrag(control: HTMLButtonElement, pointer: PointerEvent, update: (event: PointerEvent) => boolean) {
      if (!enabled || pointer.button !== 0 || cancelDrag) return
      pointer.preventDefault(); pointer.stopPropagation()
      const id = pointer.pointerId
      let moved = false
      actions.startDrag(); control.focus()
      const dragEvents = new AbortController()
      const finish = (cancelled: boolean) => {
        if (!cancelDrag) return
        cancelDrag = undefined
        dragEvents.abort()
        if (control.hasPointerCapture(id)) control.releasePointerCapture(id)
        actions.finishDrag(cancelled || !moved)
      }
      cancelDrag = () => finish(true)
      control.addEventListener('pointermove', event => {
        if (event.pointerId !== id) return
        moved = update(event)
      }, { signal: dragEvents.signal })
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) control.addEventListener(type, event => {
        if ((event as PointerEvent).pointerId === id) finish(type !== 'pointerup')
      }, { signal: dragEvents.signal })
      control.setPointerCapture(id)
    }
    on(handle, 'pointerdown', event => {
      const pointer = event as PointerEvent
      const start = actions.worldPoint({ x: pointer.clientX, y: pointer.clientY }), origin = { ...current.position }
      beginDrag(handle, pointer, event => {
        const point = actions.worldPoint({ x: event.clientX, y: event.clientY })
        actions.updateDrag(current.id, { position: { x: origin.x + point.x - start.x, y: origin.y + point.y - start.y } })
        return point.x !== start.x || point.y !== start.y
      })
    })
    on(resize, 'pointerdown', event => {
      const pointer = event as PointerEvent, start = current
      beginDrag(resize, pointer, event => {
        const size = resizedComment(start, event.clientX - pointer.clientX, event.clientY - pointer.clientY)
        actions.updateDrag(current.id, size)
        return size.width !== start.width || size.height !== start.height
      })
    })
    // Wheel gestures over a note must not move the underlying diagram.
    on(element, 'wheel', event => event.stopPropagation())
    layer!.append(element); update(comment)
    return { element, update, startEditing, dispose() {
      colorChooser?.closeFor(current.id)
      if (element.contains(doc.activeElement)) actions.focusCanvas()
      noteEvents.abort(); element.remove()
    } }
  }

  function startInsert(position?: Point) {
    if (!enabled) return
    const id = actions.insert(position)
    if (id) pendingEdit = id
  }
  insert?.addEventListener('click', () => startInsert(), { signal: events.signal })

  return {
    insert: startInsert,
    render(comments: readonly CanvasComment[], view?: View, editable = true) {
      currentView = view
      enabled = editable && !!view
      if (insert) insert.disabled = !enabled
      if (!layer) return
      layer.hidden = !view
      if (!view) { colorChooser?.close(); return }
      for (const [id, note] of notes) if (!comments.some(comment => comment.id === id)) { note.dispose(); notes.delete(id) }
      for (const comment of comments) {
        let note = notes.get(comment.id)
        if (!note) { note = createNote(comment); notes.set(comment.id, note) }
        note.update(comment)
        const position = toScreen(comment.position, view)
        Object.assign(note.element.style, { left: `${position.x}px`, top: `${position.y}px` })
        if (pendingEdit === comment.id) { note.startEditing(); pendingEdit = undefined }
      }
    },
    contains(target: Node | null) { return !!layer?.contains(target) || !!colorChooser?.contains(target) },
    cancelDrag() { cancelDrag?.() },
    dispose() { cancelDrag?.(); events.abort(); for (const note of notes.values()) note.dispose(); notes.clear(); colorChooser?.dispose() },
  }
}
