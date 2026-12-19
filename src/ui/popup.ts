/* Shared screen-bound placement and size-change tracking for floating UI. */
export function placePopup(popup: HTMLElement, left: number, top: number, margin = 8) {
  const screen = popup.ownerDocument.documentElement
  popup.style.left = `${Math.max(margin, Math.min(left, screen.clientWidth - popup.offsetWidth - margin))}px`
  popup.style.top = `${Math.max(margin, Math.min(top, screen.clientHeight - popup.offsetHeight - margin))}px`
}

export function placeAnchoredPopup(popup: HTMLElement, anchor: HTMLElement) {
  const rect = anchor.getBoundingClientRect()
  const frame = anchor.closest?.<HTMLElement>('.toolbar-frame')
  const dock = frame?.dataset.dock
  if (frame && (dock === 'left' || dock === 'right')) {
    const side = frame.getBoundingClientRect()
    placePopup(popup, dock === 'left' ? side.right + 4 : side.left - popup.offsetWidth - 4, rect.top, 4)
    return
  }
  const below = rect.bottom + 4
  const flip = below + popup.offsetHeight + 4 > popup.ownerDocument.documentElement.clientHeight
  placePopup(popup, rect.left, flip ? rect.top - popup.offsetHeight - 4 : below, 4)
}

export function observePopup(popup: HTMLElement, position: () => void) {
  const observer = new ResizeObserver(() => { if (!popup.hidden) position() })
  observer.observe(popup)
  return () => observer.disconnect()
}
