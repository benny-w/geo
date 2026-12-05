/* Shared keyboard navigation for construction bars and inline numeric controls. */
export function bindConstructionKeys(element: HTMLElement, actions: { escape(): void; undo(): void }, signal: AbortSignal) {
  element.addEventListener('keydown', event => {
    if (!event.defaultPrevented && !event.isComposing && !event.altKey) {
      if (!event.ctrlKey && !event.metaKey && event.key === 'Escape') {
        event.preventDefault(); actions.escape()
      } else if (!event.shiftKey && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault(); actions.undo()
      }
    }
    event.stopPropagation()
  }, { signal })
}
