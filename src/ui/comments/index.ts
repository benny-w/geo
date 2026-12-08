/* Owns sticky-note editing, math previews, pointer capture, and DOM cleanup. */
import type { Point } from '../../geometry/types'
import type { View } from '../../canvas/view'
import { toScreen } from '../../canvas/view'
import { defaultCommentWidth, minCommentWidth, maxCommentWidth, maxCommentLength,
  type CanvasComment, type CommentChange } from '../../document/comments'
import { bindCommentEditing } from './editing'
import { createCommentColors } from './colors'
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

export function createCanvasComments(layer: HTMLElement | null, insert: HTMLButtonElement | null, colorPopup: HTMLElement | null, recent: RecentColors, actions: CommentActions) {
  const events = new AbortController()
  const notes = new Map<string, ReturnType<typeof createNote>>()
  let pendingEdit: string | undefined
  let cancelDrag: (() => void) | undefined
  let enabled = true
  const colorChooser = colorPopup?.querySelector('.attributes-color-controls')
    ? createCommentColors(colorPopup, recent, actions.change, actions.history) : undefined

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
    const resize = doc.createElement('button')
    resize.type = 'button'; resize.className = 'comment-resize'
    resize.setAttribute('aria-label', 'Resize comment horizontally'); resize.title = 'Drag to resize; arrow keys to adjust width'
    body.className = 'comment-body'; preview.className = 'comment-preview'; input.className = 'comment-input'
    input.setAttribute('aria-label', 'Comment text'); input.setAttribute('placeholder', 'Comment… ($…$ for LaTeX)')
    input.maxLength = maxCommentLength; input.spellcheck = false
    const colors = (['color', 'backgroundColor'] as const).map(property => {
      const control = doc.createElement('button')
      control.type = 'button'; control.className = property === 'color' ? 'comment-color' : 'comment-background-color'
      control.setAttribute('aria-label', property === 'color' ? 'Note text color' : 'Note background color')
      control.setAttribute('aria-expanded', 'false')
      control.title = property === 'color' ? 'Text color' : 'Background color'
      return { property, control }
    })
    header.append(handle, ...colors.map(({ control }) => control), edit, toggle, remove); body.append(preview, input); element.append(header, body, resize)
    let current = comment, editing = false, rendered: string | undefined
    const on = (target: HTMLElement, type: string, listener: EventListener) => target.addEventListener(type, listener, { signal: noteEvents.signal })
    const resetGrouping = bindCommentEditing(input, (text, group) => actions.change(current.id, { text }, group),
      actions.history, noteEvents.signal, colors.map(({ control }) => control))

    function update(next: CanvasComment) {
      current = next
      for (const control of [handle, toggle, edit, remove, input, resize, ...colors.map(({ control }) => control)]) control.disabled = !enabled
      if (next.minimized) { editing = false; resetGrouping() }
      element.classList.toggle('minimized', next.minimized)
      body.hidden = next.minimized
      resize.hidden = next.minimized
      element.style.width = next.minimized || next.width === undefined ? '' : `${next.width}px`
      input.hidden = !editing; preview.hidden = editing
      if (input.value !== next.text) { resetGrouping(); input.value = next.text }
      element.style.setProperty('--comment-color', next.color ?? '')
      element.style.setProperty('--comment-background', next.backgroundColor ?? '')
      for (const { property, control } of colors) {
        control.style.setProperty('--color', next[property] ?? (property === 'color' ? '#222222' : '#fff3ab'))
        control.hidden = next.minimized
      }
      if ((next.minimized || !enabled) && colorChooser?.contains(doc.activeElement)) actions.focusCanvas()
      colorChooser?.sync(next, !enabled)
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
      handle.textContent = (next.minimized ? next.text.split('\n')[0].trim() : '') || 'Comment'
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
    for (const { property, control } of colors) {
      on(control, 'click', () => { resetGrouping(); colorChooser?.open(current, property, control) })
    }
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
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[key.key]
      if (!enabled || !delta || key.altKey || key.ctrlKey || key.metaKey) return
      key.preventDefault(); key.stopPropagation()
      const step = key.shiftKey ? 1 : 0.1
      actions.change(current.id, { position: { x: current.position.x + delta[0] * step, y: current.position.y + delta[1] * step } })
    })
    const clampWidth = (width: number) => Math.max(minCommentWidth, Math.min(maxCommentWidth, width))
    on(resize, 'keydown', event => {
      const key = event as KeyboardEvent
      if (key.key === 'Escape' && cancelDrag) { key.preventDefault(); key.stopPropagation(); cancelDrag(); return }
      if (!enabled || !['ArrowLeft', 'ArrowRight'].includes(key.key) || key.altKey || key.ctrlKey || key.metaKey) return
      key.preventDefault(); key.stopPropagation()
      actions.change(current.id, { width: clampWidth((current.width ?? defaultCommentWidth) +
        (key.key === 'ArrowLeft' ? -1 : 1) * (key.shiftKey ? 100 : 20)) })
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
        moved = update(event) || moved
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
      const pointer = event as PointerEvent, width = current.width ?? defaultCommentWidth
      beginDrag(resize, pointer, event => {
        actions.updateDrag(current.id, { width: clampWidth(width + event.clientX - pointer.clientX) })
        return event.clientX !== pointer.clientX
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
