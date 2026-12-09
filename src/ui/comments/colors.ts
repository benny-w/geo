/* Uses the shared object color chooser with soft note presets and the same toolkit. */
import type { CanvasComment, CommentChange } from '../../document/comments'
import type { RecentColors } from '../../presentation/recent-colors'
import { createColorControls } from '../attributes/colors'
import { observePopup, placePopup } from '../popup'

const noteColors = [
  { name: 'Butter yellow', value: '#fff3ab' },
  { name: 'Peach', value: '#ffdab9' },
  { name: 'Rose', value: '#f8cedb' },
  { name: 'Lavender', value: '#e2d5f5' },
  { name: 'Sky blue', value: '#cde8f7' },
  { name: 'Mint', value: '#d2edda' },
  { name: 'Sage', value: '#dfe8c5' },
  { name: 'Cream', value: '#f5efdf' },
  { name: 'Ink', value: '#222222' },
]
// Choose one ink color for both the body and its 10% darker header.
export function commentTextColor(background: string): string {
  const luminance = (color: string, scale = 1) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = parseInt(color.slice(1 + index * 2, 3 + index * 2), 16) / 255 * scale
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  }, 0)
  const darkContrast = (luminance(background, 0.9) + 0.05) / (luminance('#222222') + 0.05)
  const lightContrast = 1.05 / (luminance(background) + 0.05)
  return darkContrast >= lightContrast ? '#222222' : '#ffffff'
}

export function createCommentColors(popup: HTMLElement, recent: RecentColors,
  change: (id: string, patch: CommentChange, group?: object) => void, history: (direction: -1 | 1) => void, canvas?: HTMLCanvasElement) {
  const doc = popup.ownerDocument, events = new AbortController(), options = { signal: events.signal }
  const root = popup.querySelector<HTMLElement>('.attributes-color-controls')!
  const title = popup.querySelector<HTMLElement>('.comment-colors-title')!
  let active: { id: string; anchor: HTMLButtonElement } | undefined
  let group: object | undefined
  const controls = createColorControls(root, recent, color => {
    if (active) {
      group ??= {}; change(active.id, { backgroundColor: color }, group); controls.sync(color, false)
    }
  }, false, noteColors, canvas)
  function position() {
    if (!active) return
    const rect = active.anchor.getBoundingClientRect()
    placePopup(popup, rect.left, rect.bottom + 4)
  }
  let stopObserving: (() => void) | undefined
  function close(focus = false) {
    if (popup.hidden) return
    const anchor = active?.anchor
    popup.hidden = true; controls.close(); active = undefined; group = undefined
    stopObserving?.(); stopObserving = undefined
    anchor?.setAttribute('aria-expanded', 'false')
    if (focus || popup.contains(doc.activeElement)) anchor?.focus({ preventScroll: true })
  }
  function sync(comment: CanvasComment, disabled: boolean) {
    if (active?.id !== comment.id) return
    if (disabled || comment.minimized) { close(); return }
    controls.sync(comment.backgroundColor ?? '#fff3ab', false)
  }
  popup.querySelector('.comment-colors-close')!.addEventListener('click', () => close(true), options)
  doc.addEventListener('click', event => {
    if (active && !popup.contains(event.target as Node) && !active.anchor.contains(event.target as Node)) close()
  }, options)
  doc.addEventListener('keydown', event => {
    if (popup.hidden || event.defaultPrevented || event.isComposing) return
    if (event.key === 'Escape') { event.preventDefault(); close(true); return }
    if (!popup.contains(doc.activeElement) || event.altKey || !(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    if (key === 'z' || key === 'y') {
      event.preventDefault(); group = undefined; history(key === 'y' || event.shiftKey ? 1 : -1)
    }
  }, options)
  for (const type of ['pointerdown', 'change', 'focusout', 'keyup', 'click']) popup.addEventListener(type, () => { group = undefined }, options)
  window.addEventListener('resize', () => close(), options)
  return {
    open(comment: CanvasComment, anchor: HTMLButtonElement) {
      const same = active?.id === comment.id
      close()
      if (same) return
      active = { id: comment.id, anchor }; popup.hidden = false
      title.textContent = 'Note background color'
      anchor.setAttribute('aria-expanded', 'true'); sync(comment, false); position()
      stopObserving = observePopup(popup, position)
    },
    sync, close,
    closeFor(id: string) { if (active?.id === id) close() },
    contains(target: Node | null) { return !popup.hidden && popup.contains(target) },
    dispose() { close(); controls.dispose(); events.abort() },
  }
}
