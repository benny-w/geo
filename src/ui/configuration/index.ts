/* Sidebar events, cancellable searches, and candidate selection; no evaluation. */
import { wizardAnchor } from '../toolbar/wizards'
import { setSelectOptions } from '../select-options'
import { getSettings, subscribeSettings } from '../../settings/model'
import { bindSuggestions } from '../editor/suggestions'
import type { ConfigurationSymmetries } from '../../geometry/configuration-equivalence'
import { configurationLimit } from '../../geometry/configuration-search'
import type { ConfigurationAlignment } from '../../language/configuration'

type PointReference = ConfigurationAlignment['first']
const pointOptionId = (point: PointReference) => typeof point === 'number' ? `row:${point}` : point

export interface ConfigurationActions {
  open(): void
  pointReferences(): PointReference[]
  search(source: string, options: ConfigurationSymmetries & { alignment?: ConfigurationAlignment },
    cancelled: () => boolean, onProgress: (fraction: number) => void): Promise<number>
  choose(index: number): boolean
}

export interface ConfigurationDraft extends ConfigurationSymmetries {
  conditions: string
  direction: string
  first: string
  second: string
}

export function createConfigurationWizard(element: HTMLElement, toggle: HTMLButtonElement, actions: ConfigurationActions, draft?: ConfigurationDraft) {
  const events = new AbortController()
  const options = { signal: events.signal }
  const input = element.querySelector<HTMLTextAreaElement>('.configuration-conditions')!
  const form = element.querySelector<HTMLFormElement>('form')!
  const submit = element.querySelector<HTMLButtonElement>('.configuration-submit')!
  const closeButton = element.querySelector<HTMLButtonElement>('.configuration-close')!
  const status = element.querySelector<HTMLOutputElement>('.configuration-status')!
  const progress = element.querySelector<HTMLProgressElement>('.configuration-progress')!
  const results = element.querySelector<HTMLElement>('.configuration-results')!
  const rotations = element.querySelector<HTMLInputElement>('.configuration-count-rotations')!
  const reflections = element.querySelector<HTMLInputElement>('.configuration-count-reflections')!
  const translations = element.querySelector<HTMLInputElement>('.configuration-count-translations')!
  const direction = element.querySelector<HTMLSelectElement>('.configuration-alignment')!
  const endpoints = element.querySelector<HTMLElement>('.configuration-alignment-points')!
  const first = element.querySelector<HTMLSelectElement>('.configuration-alignment-first')!
  const second = element.querySelector<HTMLSelectElement>('.configuration-alignment-second')!
  let generation = 0, busy = false
  let selected = -1
  let resultEvents = new AbortController()
  let points: PointReference[] | undefined
  let countUnalignedRotations = false

  input.value = draft?.conditions ?? ''
  direction.value = draft?.direction ?? ''
  rotations.checked = draft?.countRotations ?? false
  reflections.checked = draft?.countReflections ?? false
  translations.checked = draft?.countTranslations ?? false
  updateAlignmentControls()

  function refreshPoints() {
    if (element.hidden) return
    const references = actions.pointReferences()
    if (points?.length === references.length && points.every((point, i) => point === references[i])) return
    const choices = [{ id: '', name: 'Choose point' }, ...references.map(point => ({
      id: pointOptionId(point), name: typeof point === 'number' ? `Row ${point}` : point,
    }))]
    const selections = points ? [first.value, second.value] : [draft?.first ?? '', draft?.second ?? '']
    for (const [index, select] of [first, second].entries()) {
      const value = selections[index]
      setSelectOptions(select, choices, choices.some(choice => choice.id === value) ? value : '')
    }
    points = references
  }

  function updateAlignmentControls() {
    const aligned = !!direction.value
    if (aligned && !rotations.disabled) {
      countUnalignedRotations = rotations.checked
      rotations.checked = false
    } else if (!aligned && rotations.disabled) rotations.checked = countUnalignedRotations
    rotations.disabled = aligned
    endpoints.hidden = !aligned
  }

  function invalidate() {
    generation++
    busy = false
    selected = -1
    submit.textContent = 'Find configurations'
    element.setAttribute('aria-busy', 'false')
    progress.hidden = true
    progress.value = 0
    resultEvents.abort()
    resultEvents = new AbortController()
    results.replaceChildren()
    status.textContent = ''
  }

  function close() {
    const wasOpen = !element.hidden
    invalidate()
    element.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
    if (wasOpen) wizardAnchor(toggle).focus()
  }

  toggle.addEventListener('click', () => {
    if (!element.hidden) { close(); return }
    actions.open()
    element.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    refreshPoints()
    input.focus()
  }, options)
  closeButton.addEventListener('click', close, options)
  input.addEventListener('input', invalidate, options)
  for (const checkbox of [rotations, reflections, translations]) checkbox.addEventListener('change', invalidate, options)
  direction.addEventListener('change', () => {
    updateAlignmentControls()
    invalidate()
  }, options)
  for (const select of [first, second]) select.addEventListener('change', invalidate, options)
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return }
    // Native text selection and text undo belong to the condition editor.
    if (event.target === input) event.stopPropagation()
  }, options)

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (busy) { invalidate(); return }
    invalidate()
    const axis = direction.value
    let alignment: ConfigurationAlignment | undefined
    if (axis === 'horizontal' || axis === 'vertical') {
      const from = points?.find(point => pointOptionId(point) === first.value)
      const to = points?.find(point => pointOptionId(point) === second.value)
      if (from === undefined || to === undefined || from === to) {
        status.textContent = 'Choose two different points for alignment.'
        return
      }
      alignment = { direction: axis, first: from, second: to }
    }
    const current = generation
    const cancelled = () => current !== generation || events.signal.aborted
    busy = true
    submit.textContent = 'Stop search'
    element.setAttribute('aria-busy', 'true')
    progress.hidden = false
    status.textContent = 'Searching…'
    try {
      const count = await actions.search(input.value, {
        countRotations: !alignment && !!rotations.checked, countReflections: !!reflections.checked, countTranslations: !!translations.checked,
        alignment,
      }, cancelled, fraction => {
        if (!cancelled()) progress.value = Math.max(progress.value, Math.min(0.99, fraction))
      })
      if (cancelled()) return
      progress.value = 1
      status.textContent = count >= configurationLimit ? `≥ ${configurationLimit} configurations found` :
        count ? `${count} configuration${count === 1 ? '' : 's'}` : 'No configurations found.'
      const buttons = Array.from({ length: count }, (_, index) => {
        const button = element.ownerDocument.createElement('button')
        button.type = 'button'
        button.textContent = `Configuration ${index + 1}`
        button.setAttribute('aria-pressed', 'false')
        button.addEventListener('click', () => {
          if (selected === index) return
          if (!actions.choose(index)) { invalidate(); return }
          selected = index
          buttons.forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)))
        }, { signal: resultEvents.signal })
        return button
      })
      results.replaceChildren(...buttons)
    } catch (error) {
      if (!cancelled()) {
        progress.hidden = true
        status.textContent = error instanceof Error ? error.message : 'Search failed.'
      }
    } finally {
      if (!cancelled()) {
        busy = false
        submit.textContent = 'Find configurations'
        element.setAttribute('aria-busy', 'false')
      }
    }
  }, options)
  const suggestions = bindSuggestions(input, element.querySelector('.function-suggestions'), () => getSettings().editor.suggestions)
  const unsubscribe = subscribeSettings((next, previous) => {
    suggestions.refresh()
    if (JSON.stringify(next.aliases) !== JSON.stringify(previous.aliases) ||
      JSON.stringify(next.disabledBuiltinAliases) !== JSON.stringify(previous.disabledBuiltinAliases)) invalidate()
  })
  return { close, invalidate, refreshPoints, getDraft(): ConfigurationDraft {
    return {
      conditions: input.value, direction: direction.value,
      first: points ? first.value : draft?.first ?? '', second: points ? second.value : draft?.second ?? '',
      countRotations: rotations.disabled ? countUnalignedRotations : rotations.checked,
      countReflections: reflections.checked, countTranslations: translations.checked,
    }
  }, dispose() {
    if (events.signal.aborted) return
    unsubscribe()
    suggestions.dispose()
    invalidate()
    events.abort()
    resultEvents.abort()
    // A reused textarea can retain native undo entries even when its value is already empty.
    const nextInput = input.cloneNode() as HTMLTextAreaElement
    nextInput.value = ''
    input.parentElement!.insertBefore(nextInput, input)
    input.remove()
    direction.value = ''
    updateAlignmentControls()
    rotations.checked = reflections.checked = translations.checked = false
    first.replaceChildren()
    second.replaceChildren()
    element.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
  } }
}
