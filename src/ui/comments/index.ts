/* Owns sticky-note editing, math previews, pointer capture, and DOM cleanup. */
import type { Point } from '../../geometry/types'
import type { View } from '../../canvas/view'
import { toScreen } from '../../canvas/view'
import { maxCommentLength, type CanvasComment, type CommentChange } from '../../document/comments'
import { commentMarkup } from './math'

interface CommentActions {
  insert(): string | undefined
  change(id: string, change: CommentChange, group?: object): void
  remove(id: string): void
  startDrag(): void
  move(id: string, position: Point): void
  finishDrag(cancelled: boolean): void
  worldPoint(client: Point): Point
  focusCanvas(): void
}

export function createCanvasComments(layer: HTMLElement | null, insert: HTMLButtonElement | null, actions: CommentActions) {
  const events = new AbortController()
  const notes = new Map<string, ReturnType<typeof createNote>>()
  let pendingEdit: string | undefined
  let cancelDrag: (() => void) | undefined
  let enabled = true

  function createNote(comment: CanvasComment) {
    const doc = layer!.ownerDocument, noteEvents = new AbortController()
    const element = doc.createElement('section'), header = doc.createElement('div')
    element.className = 'canvas-comment'; element.setAttribute('aria-label', 'Comment')
    header.className = 'comment-header'
    const handle = doc.createElement('button')
    handle.type = 'button'; handle.className = 'comment-handle'; handle.textContent = 'Comment'
    handle.setAttribute('aria-label', 'Move comment'); handle.title = 'Drag to move; arrow keys to nudge'
    const toggle = doc.createElement('button'), edit = doc.createElement('button'), remove = doc.createElement('button')
    for (const button of [toggle, edit, remove]) button.type = 'button'
    toggle.className = 'comment-toggle'; edit.className = 'comment-edit'; remove.className = 'comment-delete'
    remove.textContent = '×'; remove.setAttribute('aria-label', 'Delete comment'); remove.title = 'Delete comment'
    const body = doc.createElement('div'), preview = doc.createElement('div'), input = doc.createElement('textarea')
    body.className = 'comment-body'; preview.className = 'comment-preview'; input.className = 'comment-input'
    input.setAttribute('aria-label', 'Comment text'); input.setAttribute('placeholder', 'Comment… ($…$ for LaTeX)')
    input.maxLength = maxCommentLength; input.spellcheck = false
    header.append(handle, edit, toggle, remove); body.append(preview, input); element.append(header, body)
    let current = comment, editing = false, group: object | undefined, rendered: string | undefined
    const on = (target: HTMLElement, type: string, listener: EventListener) => target.addEventListener(type, listener, { signal: noteEvents.signal })

    function update(next: CanvasComment) {
      current = next
      for (const control of [handle, toggle, edit, remove, input]) control.disabled = !enabled
      if (next.minimized) { editing = false; group = undefined }
      element.classList.toggle('minimized', next.minimized)
      body.hidden = next.minimized
      input.hidden = !editing; preview.hidden = editing
      if (input.value !== next.text) input.value = next.text
      if (rendered !== next.text) {
        preview.innerHTML = commentMarkup(next.text)
        rendered = next.text
      }
      toggle.textContent = next.minimized ? '+' : '−'
      toggle.setAttribute('aria-label', next.minimized ? 'Open comment' : 'Minimize comment')
      toggle.setAttribute('aria-expanded', String(!next.minimized))
      toggle.title = next.minimized ? 'Open comment' : 'Minimize comment'
      edit.hidden = next.minimized; edit.textContent = editing ? 'Done' : 'Edit'
      edit.setAttribute('aria-label', editing ? 'Finish editing comment' : 'Edit comment')
      handle.textContent = next.minimized ? next.text.split('\n')[0].trim() || 'Comment' : 'Comment'
    }
    function startEditing() {
      if (!enabled || current.minimized) return
      editing = true; group = {}; update(current); input.focus()
    }
    function finishEditing() {
      editing = false; group = undefined; update(current); actions.focusCanvas()
    }
    on(edit, 'click', () => editing ? finishEditing() : startEditing())
    on(preview, 'dblclick', startEditing)
    on(toggle, 'click', () => { cancelDrag?.(); actions.change(current.id, { minimized: !current.minimized }) })
    on(remove, 'click', () => { cancelDrag?.(); actions.remove(current.id); actions.focusCanvas() })
    on(input, 'input', () => actions.change(current.id, { text: input.value }, group))
    on(input, 'keydown', event => {
      const key = event as KeyboardEvent
      if (key.key === 'Escape' || (key.ctrlKey || key.metaKey) && key.key === 'Enter') {
        key.preventDefault(); key.stopPropagation(); finishEditing()
      }
    })
    on(handle, 'keydown', event => {
      const key = event as KeyboardEvent
      if (key.key === 'Escape' && cancelDrag) { key.preventDefault(); key.stopPropagation(); cancelDrag(); return }
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[key.key]
      if (!enabled || !delta || key.altKey || key.ctrlKey || key.metaKey) return
      key.preventDefault(); key.stopPropagation()
      const step = key.shiftKey ? 1 : 0.1
      actions.change(current.id, { position: { x: current.position.x + delta[0] * step, y: current.position.y + delta[1] * step } })
    })
    on(handle, 'pointerdown', event => {
      const pointer = event as PointerEvent
      if (!enabled || pointer.button !== 0 || cancelDrag) return
      pointer.preventDefault(); pointer.stopPropagation()
      const start = actions.worldPoint({ x: pointer.clientX, y: pointer.clientY }), origin = { ...current.position }
      const id = pointer.pointerId
      let moved = false
      actions.startDrag(); handle.focus()
      const dragEvents = new AbortController()
      const finish = (cancelled: boolean) => {
        if (!cancelDrag) return
        cancelDrag = undefined
        dragEvents.abort()
        if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id)
        actions.finishDrag(cancelled || !moved)
      }
      cancelDrag = () => finish(true)
      handle.addEventListener('pointermove', event => {
        if (event.pointerId !== id) return
        const point = actions.worldPoint({ x: event.clientX, y: event.clientY })
        moved ||= point.x !== start.x || point.y !== start.y
        if (moved) actions.move(current.id, { x: origin.x + point.x - start.x, y: origin.y + point.y - start.y })
      }, { signal: dragEvents.signal })
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, event => {
        if ((event as PointerEvent).pointerId === id) finish(type !== 'pointerup')
      }, { signal: dragEvents.signal })
      handle.setPointerCapture(id)
    })
    // Wheel gestures over a note must not move the underlying diagram.
    on(element, 'wheel', event => event.stopPropagation())
    layer!.append(element); update(comment)
    return { element, update, startEditing, dispose() { noteEvents.abort(); element.remove() } }
  }

  insert?.addEventListener('click', () => {
    if (!enabled) return
    const id = actions.insert()
    if (id) pendingEdit = id
  }, { signal: events.signal })

  return {
    render(comments: readonly CanvasComment[], view?: View, editable = true) {
      enabled = editable && !!view
      if (insert) insert.disabled = !enabled
      if (!layer) return
      layer.hidden = !view
      if (!view) return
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
    contains(target: Node | null) { return !!layer?.contains(target) },
    cancelDrag() { cancelDrag?.() },
    dispose() { cancelDrag?.(); events.abort(); for (const note of notes.values()) note.dispose(); notes.clear() },
  }
}
