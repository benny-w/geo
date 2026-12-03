/* Owns inversion controls, read-only definition panels and split-layout lifecycle. */
import { wizardAnchor } from '../toolbar/wizards'
import { observePopup, placePopup } from '../popup'

export interface InversionActions {
  open(name: string): void
  close(): void
  labels(starred: boolean): void
  curves(fullCircles: boolean): void
  create(): Promise<void>
}
export function createInversionWizard(root: HTMLElement, actions: InversionActions) {
  const toggle = root.querySelector<HTMLButtonElement>('.inversion-open')
  const pane = root.querySelector<HTMLElement>('.inversion-pane')
  const prompt = root.querySelector<HTMLElement>('.inversion-prompt')
  if (!toggle || !pane || !prompt?.querySelector('form') || !pane.querySelector('.inversion-source')) return undefined
  const events = new AbortController(), options = { signal: events.signal }
  const input = prompt.querySelector<HTMLInputElement>('input')!
  const status = prompt.querySelector<HTMLOutputElement>('output')!
  const source = pane.querySelector<HTMLTextAreaElement>('.inversion-source')!
  const stars = pane.querySelector<HTMLInputElement>('.inversion-stars')!
  const circles = pane.querySelector<HTMLInputElement>('.inversion-full-circles')!
  const create = pane.querySelector<HTMLButtonElement>('.inversion-create')!
  const exportStatus = pane.querySelector<HTMLOutputElement>('output')!
  const editor = root.querySelector<HTMLTextAreaElement>('#equations')!
  let opened = false
  let stopObserving: (() => void) | undefined
  const disabled = new Map<HTMLButtonElement, boolean>()

  function place() {
    const rect = wizardAnchor(toggle!).getBoundingClientRect()
    placePopup(prompt!, rect.left, rect.bottom + 4)
  }
  function closePrompt(restoreFocus = false) {
    stopObserving?.(); stopObserving = undefined
    prompt!.hidden = true
    toggle!.setAttribute('aria-expanded', String(opened))
    if (restoreFocus) wizardAnchor(toggle!).focus()
  }
  function close() {
    if (!opened) return
    actions.close()
    opened = false
    root.classList.remove('inversion-active')
    pane!.hidden = true
    editor.readOnly = false
    for (const [button, value] of disabled) button.disabled = value
    disabled.clear()
    toggle!.setAttribute('aria-expanded', 'false')
    wizardAnchor(toggle!).focus()
  }
  toggle.addEventListener('click', () => {
    if (opened) return
    if (!prompt.hidden) { closePrompt(); return }
    input.value = ''; status.textContent = ''; prompt.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    place(); stopObserving = observePopup(prompt, place); input.focus()
  }, options)
  prompt.querySelector('form')!.addEventListener('submit', event => {
    event.preventDefault()
    try {
      actions.open(input.value.trim())
      opened = true
      root.classList.add('inversion-active')
      pane.hidden = false
      editor.readOnly = true
      for (const button of root.querySelectorAll<HTMLButtonElement>('.toolbar button, .projects-open')) {
        disabled.set(button, button.disabled); button.disabled = true
      }
      closePrompt()
      root.querySelector<HTMLCanvasElement>('canvas')?.focus({ preventScroll: true })
    } catch (error) { status.textContent = error instanceof Error ? error.message : 'Could not open inversion.'; place() }
  }, options)
  prompt.querySelector('.inversion-cancel')!.addEventListener('click', () => closePrompt(true), options)
  prompt.ownerDocument.addEventListener('pointerdown', event => {
    if (!prompt.hidden && !prompt.contains(event.target as Node) && !toggle.contains(event.target as Node)) closePrompt()
  }, options)
  prompt.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePrompt(true) }
  }, options)
  window.addEventListener('resize', () => { if (!prompt.hidden) place() }, options)
  root.querySelector('.toolbar')?.addEventListener('scroll', () => { if (!prompt.hidden) place() }, options)
  pane.querySelector('.inversion-close')!.addEventListener('click', close, options)
  stars.addEventListener('change', () => actions.labels(stars.checked), options)
  circles.addEventListener('change', () => actions.curves(circles.checked), options)
  create.addEventListener('click', async () => {
    create.disabled = true; exportStatus.textContent = ''
    try { await actions.create() }
    catch (error) { exportStatus.textContent = error instanceof Error ? error.message : 'Could not create project.' }
    finally { create.disabled = false }
  }, options)
  return { get isOpen() { return opened }, get starred() { return stars.checked }, get fullCircles() { return circles.checked },
    canvas: pane.querySelector<HTMLCanvasElement>('canvas')!,
    definitions(value: string) { if (source.value !== value) source.value = value },
    close,
    dispose() { close(); closePrompt(); events.abort() },
  }
}
