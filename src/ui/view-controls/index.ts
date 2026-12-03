/* Binds the axes visibility control and releases its listener on disposal. */
export function createAxesToggle(button: HTMLButtonElement, initial: boolean, onChange: () => void) {
  const events = new AbortController()
  function setVisible(visible: boolean) {
    button.setAttribute('aria-pressed', String(visible))
    button.title = visible ? 'Hide coordinate axes' : 'Show coordinate axes'
  }
  button.addEventListener('click', onChange, { signal: events.signal })
  setVisible(initial)
  return { setVisible, dispose() { events.abort() } }
}
