/* Shares presets, live color previews, and an explicitly saved color toolkit. */
import { colors } from '../../presentation/attributes'
import { validColor, type RecentColors } from '../../presentation/recent-colors'
import { createColorEditor } from './color-editor'
import { createCanvasColorPicker } from '../canvas-color-picker'

export function createColorControls(root: HTMLElement, recent: RecentColors, onChange: (color: string) => void, region = false, presets: readonly { name: string; value: string }[] = colors, canvas?: HTMLCanvasElement) {
  const doc = root.ownerDocument
  const palette = root.querySelector<HTMLElement>('.attributes-colors')!
  const picker = root.querySelector<HTMLElement>('.attributes-color-picker')!
  const toggle = root.querySelector<HTMLButtonElement>('.attributes-color-picker-toggle')!
  const history = root.querySelector<HTMLElement>('.attributes-recent-colors')!
  const menu = root.querySelector<HTMLElement>('.attributes-color-picker-menu')!
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  let current = '', disabled = false, boundaryColor = '#333333'
  let recentEvents = new AbortController()
  const editor = createColorEditor(root, color => choose(color, false), color => recent.remember(color))
  let sampler: ReturnType<typeof createCanvasColorPicker> | undefined
  let sampleButton: HTMLButtonElement | undefined
  let sampleStatus: HTMLElement | undefined
  if (canvas) {
    sampleButton = root.querySelector<HTMLButtonElement>('.attributes-color-sample') ?? doc.createElement('button')
    sampleButton.type = 'button'
    sampleButton.className = 'attributes-color attributes-color-sample'
    sampleButton.setAttribute('aria-label', 'Pick color from canvas')
    sampleButton.dataset.tooltip = 'Pick color from canvas'
    sampleButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 8-8 8-1 5 5-1 8-8M10 6l8 8M14 6l3-3a2.8 2.8 0 0 1 4 4l-3 3M5 16l3 3" /></svg>'
    sampleButton.setAttribute('aria-pressed', 'false')
    sampleStatus = root.querySelector<HTMLElement>('.attributes-color-sample-status') ?? doc.createElement('div')
    sampleStatus.className = 'attributes-color-sample-status'
    sampleStatus.setAttribute('role', 'status')
    sampleStatus.hidden = true
    menu.classList.add('has-canvas-color-picker')
    menu.insertBefore(sampleButton, menu.querySelector('.attributes-color-preview'))
    menu.insertBefore(sampleStatus, menu.querySelector('.attributes-color-add'))
    sampler = createCanvasColorPicker(canvas, sampleButton, sampleStatus, color => {
      if (disabled) return
      choose(color, false)
      recent.remember(color)
    })
    sampleButton.addEventListener('click', () => { if (!disabled) sampler!.open() }, options)
  }

  function close() {
    sampler?.close()
    picker.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
  }
  function choose(color: string, closePicker = true) {
    if (disabled || !(validColor(color) || region && (color === 'none' || color === 'boundary'))) return
    const restoreFocus = closePicker && !picker.hidden && picker.contains(doc.activeElement)
    onChange(color.toLowerCase())
    if (closePicker) {
      close()
      if (restoreFocus) toggle.focus({ preventScroll: true })
    }
  }

  function button(color: string, name: string, signal: AbortSignal) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.className = 'attributes-color'
    element.style.setProperty('--color', color)
    element.setAttribute('aria-label', name)
    element.dataset.tooltip = name
    element.addEventListener('click', () => choose(color), { signal })
    return element
  }
  const presetChoices = presets.map(color => ({ value: color.value, element: button(color.value, color.name, lifetime.signal) }))
  const special = region ? [
    { value: 'none', element: root.querySelector<HTMLButtonElement>('.attributes-color-none')! },
    { value: 'boundary', element: root.querySelector<HTMLButtonElement>('.attributes-color-boundary')! },
  ] : []
  for (const choice of special) choice.element.addEventListener('click', () => choose(choice.value), options)
  const choices = [...special, ...presetChoices]
  palette.replaceChildren(...choices.map(choice => choice.element), toggle)
  palette.hidden = false

  function sync(color: string, hidden: boolean, boundary = color) {
    color = validColor(color) ? color.toLowerCase() : color
    current = color
    disabled = hidden
    if (sampleButton) sampleButton.disabled = hidden
    boundaryColor = boundary
    const preview = validColor(color) ? color : boundary
    editor.sync(preview, hidden, recent.values.includes(preview))
    const custom = validColor(color) && !choices.some(choice => choice.value === color)
    toggle.setAttribute('aria-pressed', String(custom))
    toggle.dataset.tooltip = custom ? `Custom color ${color}` : 'Custom color'
    toggle.setAttribute('aria-label', toggle.dataset.tooltip)
    toggle.disabled = hidden
    if (hidden) close()
    for (const choice of choices) {
      choice.element.disabled = hidden
      choice.element.setAttribute('aria-pressed', String(choice.value === color))
      if (choice.value === 'boundary') choice.element.style.setProperty('--color', boundary)
    }
    for (const element of Array.from(history.children) as HTMLButtonElement[]) {
      element.disabled = hidden
      element.setAttribute('aria-pressed', String(element.dataset.color === color))
    }
  }

  function renderRecent() {
    recentEvents.abort()
    recentEvents = new AbortController()
    history.replaceChildren(...recent.values.map(color => {
      const element = button(color, `Use ${color}`, recentEvents.signal)
      element.dataset.color = color
      return element
    }))
    history.hidden = recent.values.length === 0
    sync(current, disabled, boundaryColor)
  }
  toggle.addEventListener('click', () => {
    if (disabled) return
    picker.hidden = !picker.hidden
    if (picker.hidden) sampler?.close()
    toggle.setAttribute('aria-expanded', String(!picker.hidden))
  }, options)
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !picker.hidden) {
      event.preventDefault()
      event.stopPropagation()
      close()
      toggle.focus({ preventScroll: true })
    }
  }, options)
  // Close after the click so collapsing this menu cannot move another chooser
  // away from the pointer between its press and release.
  doc.addEventListener('click', event => { if (!root.contains(event.target as Node)) close() }, options)
  const unsubscribe = recent.subscribe(renderRecent)
  renderRecent()
  return { sync, close, dispose() {
    close()
    lifetime.abort()
    editor.dispose()
    sampleButton?.remove()
    sampleStatus?.remove()
    menu.classList.remove('has-canvas-color-picker')
    recentEvents.abort()
    unsubscribe()
    // Project switches reuse this markup; preserve the static region choices.
    palette.replaceChildren(...special.map(choice => choice.element), toggle)
    history.replaceChildren()
  } }
}
