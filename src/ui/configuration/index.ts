/* Sidebar events, cancellable searches, and candidate selection; no evaluation. */
import { wizardAnchor } from '../toolbar/wizards'
import { getSettings, subscribeSettings } from '../../settings/model'
import { bindSuggestions } from '../editor/suggestions'
import type { ConfigurationSymmetries } from '../../geometry/configuration-equivalence'
import { configurationLimit } from '../../geometry/configuration-search'

export interface ConfigurationActions {
  open(): void
  search(source: string, symmetries: ConfigurationSymmetries, cancelled: () => boolean, onProgress: (fraction: number) => void): Promise<number>
  choose(index: number): boolean
}

export function createConfigurationWizard(element: HTMLElement, toggle: HTMLButtonElement, actions: ConfigurationActions) {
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
  let generation = 0, busy = false
  let selected = -1
  let resultEvents = new AbortController()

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
    input.focus()
  }, options)
  closeButton.addEventListener('click', close, options)
  input.addEventListener('input', invalidate, options)
  for (const checkbox of [rotations, reflections, translations]) checkbox.addEventListener('change', invalidate, options)
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return }
    // Native text selection and text undo belong to the condition editor.
    if (event.target === input) event.stopPropagation()
  }, options)

  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (busy) { invalidate(); return }
    invalidate()
    const current = generation
    const cancelled = () => current !== generation || events.signal.aborted
    busy = true
    submit.textContent = 'Stop search'
    element.setAttribute('aria-busy', 'true')
    progress.hidden = false
    status.textContent = 'Searching…'
    try {
      const count = await actions.search(input.value, {
        countRotations: !!rotations.checked, countReflections: !!reflections.checked, countTranslations: !!translations.checked,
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
  const suggestions = bindSuggestions(input, element.querySelector('.function-suggestions'), () => getSettings().editor.wizardSuggestions)
  const unsubscribe = subscribeSettings((next, previous) => {
    suggestions.refresh()
    if (JSON.stringify(next.aliases) !== JSON.stringify(previous.aliases) ||
      JSON.stringify(next.disabledBuiltinAliases) !== JSON.stringify(previous.disabledBuiltinAliases)) invalidate()
  })
  return { close, invalidate, dispose() { unsubscribe(); suggestions.dispose(); invalidate(); events.abort(); resultEvents.abort(); element.hidden = true; toggle.setAttribute('aria-expanded', 'false') } }
}
