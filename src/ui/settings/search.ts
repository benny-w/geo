/* Search the live settings controls and navigate to their original section. */
export function createSettingsSearch(dialog: HTMLElement, activate: (tab: string) => void) {
  const input = dialog.querySelector<HTMLInputElement>('.settings-search')!
  const results = dialog.querySelector<HTMLElement>('.settings-search-results')!
  const events = new AbortController()
  let resultEvents = new AbortController()
  function render() {
    resultEvents.abort(); resultEvents = new AbortController()
    const query = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const entries: HTMLElement[] = []
    for (const section of dialog.querySelectorAll<HTMLElement>('[data-settings-section]')) {
      const tab = section.dataset.settingsSection!
      if (tab === 'search') continue
      const title = section.getAttribute('aria-label') ?? tab
      const controls = query.length ? [...section.querySelectorAll<HTMLElement>('.setting-row, .settings-shortcut-row, .settings-alias-row, .settings-toolbar-button, .settings-style-color, .settings-style-create, .settings-style-clone, .settings-style-apply-all')] : [section.querySelector<HTMLElement>('h2')!]
      for (const control of controls) {
        const text = (control.querySelector('span')?.textContent ?? control.textContent)?.replace(/\?/g, '').trim() ?? ''
        const terms = `${title} ${control.textContent} ${control.querySelector('input')?.value ?? ''}`.toLowerCase()
        if (!query.every(word => terms.includes(word))) continue
        const button = dialog.ownerDocument.createElement('button'); button.type = 'button'
        button.textContent = query.length ? `${title} · ${text}` : title
        button.addEventListener('click', () => {
          activate(tab)
          const group = control.closest?.<HTMLDetailsElement>('.settings-shortcut-group')
          if (group) group.open = true
          control.scrollIntoView?.({ block: 'center' })
          const target = control.querySelector<HTMLElement>('input, select') ?? control.querySelector<HTMLElement>('button') ?? control
          if (target === control) target.tabIndex = -1
          target.focus()
        }, { signal: resultEvents.signal })
        entries.push(button)
      }
    }
    results.replaceChildren(...entries)
    if (!entries.length) results.textContent = 'No matching settings.'
  }
  input.addEventListener('input', render, { signal: events.signal })
  return { render, focus() { input.focus() }, dispose() { events.abort(); resultEvents.abort() } }
}
