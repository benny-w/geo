import type { ScreenPoint, ScreenRect, View } from '../../canvas/view'
import type { ObjectRename, ObjectRenameConflict } from '../../document/renaming'
import { renamingFilterOptions, type RenamingFilter } from '../../presentation/renaming-filters'
import { wizardAnchor } from '../toolbar/wizards'

export interface RenamingObject {
  row: number
  key: string
  name: string
  type: RenamingFilter
  side?: string
  label?: { text: string; automatic: string }
}

export interface LabelRename { row: number; text: string }

export function createRenamingWizard(form: HTMLFormElement, toggle: HTMLButtonElement, canvas: HTMLElement, actions: {
  initialFilters?: readonly RenamingFilter[]
  saveFilters(filters: readonly RenamingFilter[]): void
  open(): RenamingObject[] | undefined
  apply(names: ObjectRename[], labels: LabelRename[], onConflict: (conflict: ObjectRenameConflict) => void): string | undefined
  redraw(): void
}) {
  const header = form.querySelector<HTMLElement>('.renaming-header')!
  const filterMenu = form.querySelector<HTMLDetailsElement>('.renaming-filters')!
  const filterOptions = form.querySelector<HTMLElement>('.renaming-filter-options')!
  const objects = form.querySelector<HTMLElement>('.renaming-objects')!
  const apply = form.querySelector<HTMLButtonElement>('.renaming-apply')!
  const status = form.querySelector<HTMLOutputElement>('.renaming-status')!
  const doc = form.ownerDocument
  const events = new AbortController(), options = { signal: events.signal }
  let drafts: ReturnType<typeof makeDraft>[] = []
  let revealField: HTMLInputElement | undefined
  let filters = new Set<RenamingFilter>(actions.initialFilters ?? ['point'])
  const filterInputs = new Map(renamingFilterOptions.map(({ value, label }) => {
    const control = doc.createElement('label')
    const input = doc.createElement('input')
    const text = doc.createElement('span')
    input.type = 'checkbox'
    input.value = value
    input.checked = filters.has(value)
    text.textContent = label
    control.append(input, text)
    filterOptions.append(control)
    return [value, input] as const
  }))

  filterOptions.addEventListener('change', () => {
    filters = new Set([...filterInputs].filter(([, input]) => input.checked).map(([value]) => value))
    actions.saveFilters([...filters])
    updateVisibility()
  }, options)
  filterMenu.addEventListener('toggle', () => { if (!form.hidden) actions.redraw() }, options)

  function field(card: HTMLElement, caption: string, accessibleName: string, value: string, placeholder = '') {
    const label = doc.createElement('label')
    const text = doc.createElement('span')
    const input = doc.createElement('input')
    text.textContent = caption
    input.value = value
    input.placeholder = placeholder
    input.autocomplete = 'off'
    input.spellcheck = false
    input.setAttribute('aria-label', accessibleName)
    label.append(text, input)
    card.append(label)
    return input
  }

  function makeDraft(object: RenamingObject) {
    const card = doc.createElement('div')
    card.className = object.label ? 'renaming-object ui-popup' : 'renaming-object renaming-compact ui-popup'
    const title = object.name || `Line ${object.row}`
    if (object.label) {
      const heading = doc.createElement('strong')
      heading.textContent = title
      card.append(heading)
    } else card.dataset.tooltip = title
    const name = field(card, object.label ? 'Variable' : title, `Variable name for ${title}`, object.name)
    const label = object.label && field(card, 'Label', `Label for ${title}`, object.label.text, object.label.automatic)
    return { object, card, name, label }
  }

  function showStatus(message?: string) {
    status.textContent = message ?? ''
    status.hidden = !message
    actions.redraw()
  }

  function updateVisibility() {
    for (const { object, card } of drafts) card.hidden = !filters.has(object.type)
    showStatus(!drafts.length ? 'No objects to rename.' :
      drafts.every(({ card }) => card.hidden) ? 'No objects match these filters.' : undefined)
  }

  function close(focus?: HTMLElement) {
    if (!form.hidden) {
      form.hidden = true
      filterMenu.open = false
      toggle.setAttribute('aria-expanded', 'false')
      objects.replaceChildren()
      drafts = []
      revealField = undefined
      actions.redraw()
    }
    focus?.focus({ preventScroll: true })
  }
  const cancel = () => close(wizardAnchor(toggle))

  toggle.addEventListener('click', () => {
    if (!form.hidden) { cancel(); return }
    const entries = actions.open()
    if (!entries) return
    drafts = entries.map(makeDraft)
    objects.replaceChildren(...drafts.map(({ card }) => card))
    form.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    apply.disabled = !drafts.length
    updateVisibility()
    const first = drafts.find(({ card }) => !card.hidden)?.name
    if (first) { first.focus({ preventScroll: true }); first.select() }
    else filterMenu.querySelector<HTMLElement>('summary')?.focus()
  }, options)
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (form.hidden || !drafts.length) return
    const names: ObjectRename[] = [], labels: LabelRename[] = []
    for (const { object, name, label } of drafts) {
      if (name.value.trim() !== object.name) names.push({ row: object.row, name: name.value, side: object.side })
      if (label && label.value !== object.label?.text) labels.push({ row: object.row, text: label.value })
    }
    const error = actions.apply(names, labels, ({ requested, conflicting }) => {
      const draftFor = (target: ObjectRenameConflict['requested']) => drafts.find(({ object }) =>
        object.row === target.row && object.side === target.side)
      const requestedDraft = draftFor(requested)
      const conflictingDraft = conflicting && draftFor(conflicting)
      const visible = [conflictingDraft, requestedDraft].find(draft => draft && !draft.card.hidden)
      if (visible) {
        visible.name.focus({ preventScroll: true })
        visible.name.select()
        revealField = visible.name
      } else if (requestedDraft) {
        filterMenu.open = true
        filterInputs.get(requestedDraft.object.type)?.focus()
      }
    })
    if (error) showStatus(error)
    else close(canvas)
  }, options)
  form.addEventListener('input', () => { if (!status.hidden) showStatus() }, options)
  form.querySelector<HTMLButtonElement>('.renaming-cancel')!.addEventListener('click', cancel, options)

  return {
    get isOpen() { return !form.hidden },
    close,
    cancel,
    layout(view: View, anchors: ReadonlyMap<string, ScreenPoint>) {
      if (form.hidden) return
      const visibleDrafts = drafts.filter(({ card }) => !card.hidden)
      const tray = Math.floor(view.height * 0.3)
      objects.style.maxHeight = `${tray}px`
      const top = header.offsetHeight + 18
      const sizes = visibleDrafts.map(({ card }) => ({ width: card.offsetWidth, height: card.offsetHeight }))
      function place(bottom: number) {
        const placed: ScreenRect[] = []
        return visibleDrafts.map(({ object }, index) => {
          const anchor = anchors.get(object.key)
          if (!anchor || anchor.x < 0 || anchor.y < 0 || anchor.x > view.width || anchor.y > view.height) return
          const { width, height } = sizes[index]
          const box = popoverPosition(anchor, width, height, { left: 8, right: view.width - 8, top, bottom }, placed)
          if (!box) return
          placed.push(box)
          return { box, anchor }
        })
      }
      const placements = place(view.height - 48)
      const overflow = placements.some(item => !item)
      objects.classList.toggle('renaming-overflow', overflow)
      // Measure the tray after moving cards between the canvas and the list.
      let layout = placements
      let reserved = 0
      while (overflow) {
        visibleDrafts.forEach(({ card }, index) => card.classList.toggle('renaming-anchored', !!layout[index]))
        const height = objects.offsetHeight
        if (height <= reserved) break
        reserved = height
        layout = place(view.height - 56 - reserved)
      }
      visibleDrafts.forEach(({ card }, index) => {
        const item = layout[index]
        card.classList.toggle('renaming-anchored', !!item)
        if (!item) return
        const { box, anchor } = item
        card.style.setProperty('--renaming-left', `${box.left}px`)
        card.style.setProperty('--renaming-top', `${box.top}px`)
        const x = Math.max(box.left, Math.min(box.right, anchor.x))
        const y = Math.max(box.top, Math.min(box.bottom, anchor.y))
        card.style.setProperty('--leader-x', `${x - box.left}px`)
        card.style.setProperty('--leader-y', `${y - box.top}px`)
        card.style.setProperty('--leader-length', `${Math.hypot(anchor.x - x, anchor.y - y)}px`)
        card.style.setProperty('--leader-angle', `${Math.atan2(anchor.y - y, anchor.x - x)}rad`)
      })
      // The error message can move the focused field into the scrollable tray.
      if (revealField && doc.activeElement === revealField) revealField.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      revealField = undefined
    },
    dispose() { events.abort(); close(); filterOptions.replaceChildren() },
  }
}

function popoverPosition({ x, y }: ScreenPoint, width: number, height: number, bounds: ScreenRect, placed: readonly ScreenRect[]) {
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
  const left = clamp(x - width / 2, bounds.left, bounds.right - width)
  const top = clamp(y - height / 2, bounds.top, bounds.bottom - height)
  for (const [l, t] of [[left, y - height - 12], [left, y + 12], [x + 12, top], [x - width - 12, top],
    [x + width / 2 + 12, top], [x - width * 1.5 - 12, top]]) {
    const box = { left: l, top: t, right: l + width, bottom: t + height }
    if (box.left < bounds.left || box.right > bounds.right || box.top < bounds.top || box.bottom > bounds.bottom) continue
    if (placed.some(other => box.left < other.right + 6 && box.right > other.left - 6 &&
      box.top < other.bottom + 6 && box.bottom > other.top - 6)) continue
    return box
  }
}
