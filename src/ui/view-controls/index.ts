/* Binds axes, fitting, and rotation controls and releases their listeners. */
export function createAxesToggle(button: HTMLButtonElement, initial: boolean, onChange: () => void) {
  const events = new AbortController()
  function setVisible(visible: boolean) {
    button.setAttribute('aria-pressed', String(visible))
    button.dataset.tooltip = visible ? 'Hide coordinate axes' : 'Show coordinate axes'
  }
  button.addEventListener('click', onChange, { signal: events.signal })
  setVisible(initial)
  return { setVisible, dispose() { events.abort() } }
}

export function createViewActions(root: ParentNode, actions: { fit(): void; rotate(angle: number): void }) {
  const events = new AbortController()
  const options = { signal: events.signal }
  root.querySelector('.fit-all')?.addEventListener('click', actions.fit, options)
  root.querySelector('.rotate-left')?.addEventListener('click', () => actions.rotate(Math.PI / 12), options)
  root.querySelector('.rotate-right')?.addEventListener('click', () => actions.rotate(-Math.PI / 12), options)
  return { dispose() { events.abort() } }
}
