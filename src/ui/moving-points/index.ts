/* Read-only degree analysis sidebar; the application supplies analysis and selection. */
import { wizardAnchor } from '../toolbar/wizards'

export interface MovingPointDriver {
  row: number
  name?: string
  label: string
  pathLabel: string
  baseDegree: number
}
export interface MovingPointEntry {
  row: number
  name?: string
  kind: string
  status: 'exact' | 'bound' | 'unsupported'
  degree?: number
  reason?: string
}
interface MovingPointsActions {
  open(): void
  drivers(): MovingPointDriver[]
  selectedRows(): readonly number[]
  analyze(row: number, degree: number): { entries: MovingPointEntry[]; error?: string }
  select(row: number): void
  badges(entries: readonly MovingPointEntry[]): void
}

export function degreeText(entry: MovingPointEntry): string {
  return entry.degree === undefined ? 'Unknown' : `${entry.status === 'bound' ? '≤ ' : ''}${entry.degree}`
}

export function createMovingPointsWizard(element: HTMLElement, toggle: HTMLButtonElement, actions: MovingPointsActions) {
  const events = new AbortController(), options = { signal: events.signal }
  const form = element.querySelector<HTMLFormElement>('form')!
  const driver = element.querySelector<HTMLSelectElement>('.moving-points-driver')!
  const degree = element.querySelector<HTMLInputElement>('.moving-points-degree')!
  const path = element.querySelector<HTMLElement>('.moving-points-path')!
  const selected = element.querySelector<HTMLButtonElement>('.moving-points-selected')!
  const fixed = element.querySelector<HTMLInputElement>('.moving-points-fixed')!
  const badges = element.querySelector<HTMLInputElement>('.moving-points-badges')!
  const submit = element.querySelector<HTMLButtonElement>('.moving-points-compute')!
  const status = element.querySelector<HTMLOutputElement>('.moving-points-status')!
  const results = element.querySelector<HTMLElement>('.moving-points-results')!
  const closeButton = element.querySelector<HTMLButtonElement>('.moving-points-close')!
  let drivers: MovingPointDriver[] = [], entries: MovingPointEntry[] = []
  let resultEvents = new AbortController()
  let choiceKey: string | undefined

  const current = () => drivers.find(candidate => String(candidate.row) === driver.value)
  const key = (candidate: MovingPointDriver) => candidate.name ? `name:${candidate.name}` : `row:${candidate.row}`

  function clear() {
    entries = []
    resultEvents.abort()
    resultEvents = new AbortController()
    results.replaceChildren()
    status.textContent = ''
    degree.removeAttribute('aria-invalid')
    actions.badges([])
  }

  function describe(resetDegree: boolean) {
    const candidate = current()
    choiceKey = candidate && key(candidate)
    path.textContent = candidate ? `${candidate.pathLabel} · base degree ${candidate.baseDegree}` :
      'No eligible point. Use Point(line), Point(segment), or Point(conic) on a fixed path without Restrict().'
    driver.disabled = submit.disabled = !candidate
    if (candidate) {
      degree.min = String(candidate.baseDegree)
      degree.step = String(candidate.baseDegree)
      if (resetDegree) degree.value = String(candidate.baseDegree)
    }
  }

  function refresh() {
    const previous = current()
    clear()
    drivers = actions.drivers()
    const preferred = drivers.find(candidate => key(candidate) === choiceKey) ??
      drivers.find(candidate => actions.selectedRows().includes(candidate.row)) ?? drivers[0]
    driver.replaceChildren(...drivers.map(candidate => {
      const option = element.ownerDocument.createElement('option')
      option.value = String(candidate.row)
      option.textContent = candidate.label
      return option
    }))
    driver.value = preferred ? String(preferred.row) : ''
    describe(!previous || !preferred || key(previous) !== key(preferred) || previous.baseDegree !== preferred.baseDegree)
  }

  function render() {
    resultEvents.abort()
    resultEvents = new AbortController()
    const visible = entries.filter(entry => fixed.checked || entry.degree !== 0)
    results.replaceChildren(...visible.map(entry => {
      const button = element.ownerDocument.createElement('button')
      button.type = 'button'
      button.className = 'moving-points-result'
      const heading = element.ownerDocument.createElement('span')
      heading.className = 'moving-points-result-heading'
      const name = element.ownerDocument.createElement('span')
      name.textContent = entry.name ?? `Row ${entry.row}`
      const value = element.ownerDocument.createElement('span')
      value.className = 'moving-points-value'
      value.textContent = entry.degree === undefined ? 'Unknown' : `deg ${degreeText(entry)}`
      heading.append(name, value)
      const detail = element.ownerDocument.createElement('span')
      detail.className = 'moving-points-detail'
      detail.textContent = [entry.kind, entry.reason ?? (entry.status === 'bound' ? 'Polynomial bound' : entry.degree === 0 ? 'Fixed' : 'Animated point')].filter(Boolean).join(' · ')
      button.append(heading, detail)
      button.addEventListener('click', () => actions.select(entry.row), { signal: resultEvents.signal })
      return button
    }))
    actions.badges(badges.checked ? visible.filter(entry => entry.degree !== undefined) : [])
  }

  function close(restoreFocus = true) {
    const wasOpen = !element.hidden
    clear()
    element.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
    if (wasOpen && restoreFocus) wizardAnchor(toggle).focus()
  }

  toggle.addEventListener('click', () => {
    if (!element.hidden) { close(); return }
    actions.open()
    element.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    refresh()
    driver.focus()
  }, options)
  closeButton.addEventListener('click', () => close(), options)
  driver.addEventListener('change', () => { clear(); describe(true) }, options)
  degree.addEventListener('input', clear, options)
  selected.addEventListener('click', () => {
    const candidate = drivers.find(candidate => actions.selectedRows().includes(candidate.row))
    if (!candidate) { status.textContent = 'Select an eligible point on the canvas or in the editor.'; return }
    driver.value = String(candidate.row)
    clear(); describe(true); driver.focus()
  }, options)
  fixed.addEventListener('change', render, options)
  badges.addEventListener('change', render, options)
  form.addEventListener('submit', event => {
    event.preventDefault()
    clear()
    const candidate = current(), value = Number(degree.value)
    if (!candidate) { describe(false); return }
    if (!degree.value.trim() || !Number.isSafeInteger(value) || value > 10_000 || value < candidate.baseDegree || value % candidate.baseDegree !== 0) {
      degree.setAttribute('aria-invalid', 'true')
      status.textContent = `Enter a positive integer multiple of ${candidate.baseDegree}, at most 10000.`
      degree.focus()
      return
    }
    try {
      const result = actions.analyze(candidate.row, value)
      if (result.error) { status.textContent = result.error; return }
      entries = result.entries
      const unknown = entries.filter(entry => entry.status === 'unsupported').length
      status.textContent = `${entries.length} object${entries.length === 1 ? '' : 's'} analyzed${unknown ? ` · ${unknown} unknown` : ''}. ≤ denotes an upper bound.`
      render()
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Degree analysis failed.'
    }
  }, options)
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
  }, options)

  return { get isOpen() { return !element.hidden }, close,
    invalidate() { if (!element.hidden) refresh() },
    dispose() { close(false); events.abort(); resultEvents.abort() } }
}
