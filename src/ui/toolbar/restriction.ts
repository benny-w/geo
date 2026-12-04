/* Point-first restriction controls, contextual picking prompts, and an explicit Apply action. */
import { bindCodeInput } from '../code-input'
import { constructionInputColor } from '../../construction-tools'
import type { CommandInputState } from '../../construction-tools'
import { restrictionComparisons, restrictionSummary } from '../../restriction-tools'

interface RestrictionActions {
  value(index: number, value: string): void
  restriction(comparison: string, negated: boolean): void
}

export function renderRestriction(bar: HTMLElement, state: CommandInputState, actions: RestrictionActions, signal: AbortSignal) {
  const doc = bar.ownerDocument, spec = state.plans[state.plan], inputState = state.restriction!
  const fields = bar.querySelector<HTMLElement>('.command-fields')!
  const method = bar.querySelector<HTMLSelectElement>('.command-method')!
  const status = bar.querySelector<HTMLElement>('.command-status')!
  const step = bar.querySelector<HTMLElement>('.command-step')!
  const submit = bar.querySelector<HTMLButtonElement>('.command-submit')!
  const error = bar.querySelector<HTMLElement>('.command-error')!
  const target = state.values[0][0]
  status.style.color = constructionInputColor(target ? 1 : 0, true)
  method.hidden = !target || !inputState.choosing
  submit.hidden = true
  if (!target) {
    step.textContent = 'Step 1'; status.textContent = 'Select the point to adjust'
    return
  }
  method.setAttribute('aria-label', `Restriction type for ${target}`)
  const placeholder = doc.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Choose restriction type…'; placeholder.disabled = true
  const groups = ['Measurements', 'Geometry', 'Advanced'].map(group => {
    const options = doc.createElement('optgroup'); options.label = group
    state.plans.forEach((plan, index) => {
      const label = plan.label.split(':')[0]
      if (plan.restriction?.group !== group || state.plans.findIndex(other => other.label.split(':')[0] === label) !== index) return
      const option = doc.createElement('option'); option.value = String(index); option.textContent = label
      options.append(option)
    })
    return options
  })
  method.replaceChildren(placeholder, ...groups)
  method.value = inputState.choosing ? '' : String(state.plans.findIndex(plan => plan.label.split(':')[0] === spec.label.split(':')[0]))
  if (inputState.choosing) {
    step.textContent = 'Step 2'; status.textContent = `Choose restriction type for ${target}`
    method.focus()
    return
  }
  const picked = spec.fields.reduce((count, field, index) => count + (field.kind === 'object' ? state.values[index].length : 0), 0)
  const previousValues = state.active < 0 ? spec.fields.filter(field => field.kind !== 'object').length :
    spec.fields.slice(0, state.active).filter(field => field.kind !== 'object').length
  step.textContent = `Step ${picked + previousValues + 2}`

  const summary = doc.createElement('output'); summary.className = 'restriction-summary'
  const updateSummary = () => { summary.textContent = restrictionSummary(state) }
  function choice(label: string, options: readonly (readonly [string, string])[], value: string, change: (value: string) => void) {
    const select = doc.createElement('select'); select.setAttribute('aria-label', label)
    for (const [value, text] of options) { const option = doc.createElement('option'); option.value = value; option.textContent = text; select.append(option) }
    select.value = value
    select.addEventListener('change', () => { error.textContent = ''; change(select.value); updateSummary() }, { signal })
    fields.append(select)
  }
  const current = spec.fields[state.active]
  const ready = spec.fields.every((field, i) => field.kind === 'object' && state.values[i].length >= (field.multiple ? field.minimum ?? 0 : 1))
  if (spec.restriction!.kind === 'predicate' && (!current || ready)) {
    choice('Restriction condition', [['true', 'Must hold'], ['false', 'Must not hold']], inputState.negated ? 'false' : 'true', value => {
      actions.restriction(inputState.comparison, value === 'false')
    })
  }
  if (current?.kind === 'object') {
    const candidates = state.candidates ?? [state.plan]
    const labels = [...new Set(candidates.flatMap(index => {
      const plan = state.plans[index]
      let remaining = picked
      for (const field of plan.fields) {
        if (field.kind !== 'object') continue
        if (field.multiple || !remaining--) return [field.label.toLowerCase()]
      }
      return []
    }))]
    status.textContent = `Select ${labels.join(' or ')}`
    submit.hidden = !ready
    if (ready) status.textContent = 'Select another point or apply'
  } else if (current) {
    status.textContent = spec.restriction!.kind === 'custom' ? 'Enter the condition to satisfy' : spec.label === 'Compare expressions' ? 'Enter the expressions to compare' : 'Enter the required value or expression'
    let firstInput: HTMLInputElement | undefined
    for (const [index, field] of spec.fields.entries()) {
      if (field.kind === 'object') continue
      if (spec.restriction!.kind === 'numeric' && index === spec.fields.length - 1) {
        choice('Comparison', restrictionComparisons, inputState.comparison, value => actions.restriction(value, inputState.negated))
      }
      const label = doc.createElement('label'); label.textContent = field.label
      const input = doc.createElement('input'); input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false
      input.setAttribute('aria-label', field.label); input.setAttribute('data-field', String(index))
      input.value = state.values[index][0] ?? ''
      input.addEventListener('input', () => { error.textContent = ''; actions.value(index, input.value); updateSummary() }, { signal })
      label.append(input); fields.append(label)
      bindCodeInput(input, signal)
      firstInput ??= input
    }
    firstInput?.focus()
    submit.hidden = false
  } else {
    status.textContent = `Apply condition by adjusting ${target}`
    submit.hidden = false
  }
  summary.style.color = constructionInputColor(0, true)
  updateSummary(); fields.append(summary)
  submit.textContent = 'Apply restriction'
}
