/* Owns the canvas menu, compact appearance controls, keyboard dismissal, and cleanup. */
import type { ObjectAttributes } from '../../presentation/attributes'
import type { RecentColors } from '../../presentation/recent-colors'
import { createColorControls } from '../attributes/colors'
import type { AttributeAnchor } from '../attributes/index'
import { observePopup, placePopup } from '../popup'
import { navigateMenu } from '../menu-navigation'
import { createObjectRename } from './rename'

interface RenameTarget { name: string; canKeepLabel: boolean }

export function createCanvasMenu(menu: HTMLElement, canvas: HTMLCanvasElement, recent: RecentColors, callbacks: {
  copy(cut: boolean): Promise<void>
  paste(): Promise<void>
  remove(): void
  change(patch: Partial<ObjectAttributes>): void
  expand(anchor: AttributeAnchor): void
  trace(): void
  lock(locked: boolean): void
  rename(name: string, updateLabel: boolean): string | undefined
}) {
  const doc = menu.ownerDocument
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  const paste = menu.querySelector<HTMLButtonElement>('.canvas-menu-paste')!
  const copy = menu.querySelector<HTMLButtonElement>('.canvas-menu-copy')!
  const cut = menu.querySelector<HTMLButtonElement>('.canvas-menu-cut')!
  const remove = menu.querySelector<HTMLButtonElement>('.canvas-menu-delete')!
  const rename = menu.querySelector<HTMLButtonElement>('.canvas-menu-rename')!
  const trace = menu.querySelector<HTMLButtonElement>('.canvas-menu-trace')!
  const main = menu.querySelector<HTMLElement>('.canvas-menu-main')!
  const expand = menu.querySelector<HTMLButtonElement>('.canvas-menu-expand')!
  const appearance = menu.querySelector<HTMLElement>('.canvas-menu-appearance')!
  const visible = menu.querySelector<HTMLInputElement>('.canvas-menu-visible')!
  const visibleText = menu.querySelector<HTMLElement>('.canvas-menu-visible-text')!
  const labels = menu.querySelector<HTMLInputElement>('.canvas-menu-labels')!
  const locked = menu.querySelector<HTMLInputElement>('.canvas-menu-locked')!
  const status = menu.querySelector<HTMLElement>('.canvas-menu-status')!
  const commands = [cut, copy, paste, rename, trace, expand, remove]
  let attributes: ObjectAttributes | undefined
  let renameTarget: RenameTarget | undefined
  let position = { x: 0, y: 0 }
  let stopObserving: (() => void) | undefined
  const palette = createColorControls(menu.querySelector<HTMLElement>('.attributes-color-controls')!, recent, color => change({ color }), false, undefined, canvas)
  const renameForm = createObjectRename(menu.querySelector<HTMLFormElement>('.object-rename')!, {
    submit: callbacks.rename,
    close: () => close(true),
  })

  function change(patch: Partial<ObjectAttributes>) {
    if (!attributes) return
    attributes = { ...attributes, ...patch }
    callbacks.change(patch)
    sync()
  }
  function sync() {
    visible.checked = !attributes?.hidden
    labels.checked = attributes?.labelVisible ?? false
    labels.disabled = !!attributes?.hidden
    if (attributes) palette.sync(attributes.color, attributes.hidden)
  }
  function close(restoreFocus = false) {
    stopObserving?.()
    stopObserving = undefined
    menu.hidden = true
    renameForm.close()
    main.hidden = false
    menu.classList.toggle('is-renaming', false)
    menu.setAttribute('aria-label', 'Canvas menu')
    palette.close()
    if (restoreFocus) canvas.focus({ preventScroll: true })
  }
  function place() {
    placePopup(menu, position.x, position.y)
  }
  function show() {
    menu.hidden = false
    place()
    stopObserving?.()
    stopObserving = observePopup(menu, place)
  }
  function error(message: string) {
    status.textContent = message
    status.hidden = false
    show()
    paste.focus({ preventScroll: true })
  }
  async function command(action: () => Promise<void>) {
    // Keep the original user gesture for browser clipboard permission.
    close(true)
    await action()
  }
  paste.addEventListener('click', () => { void command(callbacks.paste) }, options)
  copy.addEventListener('click', () => { void command(() => callbacks.copy(false)) }, options)
  cut.addEventListener('click', () => { void command(() => callbacks.copy(true)) }, options)
  remove.addEventListener('click', () => { close(true); callbacks.remove() }, options)
  trace.addEventListener('click', () => { close(true); callbacks.trace() }, options)
  rename.addEventListener('click', () => {
    if (!renameTarget) return
    palette.close()
    main.hidden = true
    menu.classList.toggle('is-renaming', true)
    menu.setAttribute('aria-label', 'Rename object')
    renameForm.open(renameTarget.name, renameTarget.canKeepLabel)
    place()
  }, options)
  visible.addEventListener('change', () => change({ hidden: !visible.checked }), options)
  labels.addEventListener('change', () => change({ labelVisible: labels.checked }), options)
  locked.addEventListener('change', () => callbacks.lock(locked.checked), options)
  expand.addEventListener('click', () => {
    const { x, y } = position
    close()
    callbacks.expand({
      getBoundingClientRect: () => ({ left: x - 8, right: x - 8, top: y } as DOMRect),
      setAttribute() {}, contains: () => false,
      focus: () => canvas.focus({ preventScroll: true }),
    })
  }, options)
  doc.addEventListener('pointerdown', event => { if (!menu.contains(event.target as Node)) close() }, options)
  doc.addEventListener('focusin', event => { if (!menu.contains(event.target as Node)) close() }, options)
  doc.addEventListener('keydown', event => {
    if (menu.hidden) return
    if (event.key === 'Escape') { event.preventDefault(); close(true); return }
    if (main.hidden) return
    navigateMenu(event, commands, doc.activeElement)
  }, options)
  doc.addEventListener('scroll', event => { if (!menu.contains(event.target as Node)) close() }, { ...options, capture: true })
  window.addEventListener('resize', () => close(), options)
  menu.addEventListener('toggle', () => { if (!menu.hidden) place() }, { ...options, capture: true })
  return { close, error,
    ownsClipboardFocus: () => !menu.hidden && !main.hidden && commands.includes(doc.activeElement as HTMLButtonElement),
    open(point: { x: number; y: number }, value?: ObjectAttributes, target?: RenameTarget, capabilities: { deletable?: boolean; trace?: boolean; tracing?: boolean; label?: boolean; objectCount?: number; lockable?: boolean; locked?: boolean } = {}) {
    close()
    position = point
    attributes = value
    renameTarget = target
    rename.hidden = !target
    remove.hidden = !capabilities.deletable
    trace.hidden = !capabilities.trace
    trace.setAttribute('aria-pressed', String(!!capabilities.tracing))
    visibleText.textContent = (capabilities.objectCount ?? 1) > 1 ? 'Show objects' : 'Show object'
    labels.parentElement!.hidden = capabilities.label === false
    locked.parentElement!.hidden = !capabilities.lockable
    locked.checked = !!capabilities.locked
    for (const element of [copy, cut, expand, appearance]) element.hidden = !value
    status.hidden = true
    sync()
    show()
    commands.find(button => !button.hidden)?.focus({ preventScroll: true })
  }, dispose() { close(); lifetime.abort(); palette.dispose(); renameForm.dispose() } }
}
