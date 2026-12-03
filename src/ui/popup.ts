/* Shared screen-bound placement and size-change tracking for floating UI. */
export function placePopup(popup: HTMLElement, left: number, top: number, margin = 8) {
  const screen = popup.ownerDocument.documentElement
  popup.style.left = `${Math.max(margin, Math.min(left, screen.clientWidth - popup.offsetWidth - margin))}px`
  popup.style.top = `${Math.max(margin, Math.min(top, screen.clientHeight - popup.offsetHeight - margin))}px`
}

export function observePopup(popup: HTMLElement, position: () => void) {
  const observer = new ResizeObserver(() => { if (!popup.hidden) position() })
  observer.observe(popup)
  return () => observer.disconnect()
}
