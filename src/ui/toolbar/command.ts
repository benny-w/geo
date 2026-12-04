/* One compact next-step bar shared by the default and catalog tools. */
import { constructionTools, constructionInputColor, toolStep, type CommandInputState, type ToolInputState } from '../../construction-tools'
import { commandName } from '../../settings/command-names'
import { triangleCenterLabel } from '../../geometry/triangle-center-names'
import { bindCodeInput } from '../code-input'
import { renderRestriction } from './restriction'

interface CommandActions {
  method(index: number): void
  value(index: number, value: string): void
  submit(): void
  cancel(): void
  restriction(comparison: string, negated: boolean): void
  back(): void
  restart(): void
  undo(): void
}

export function createCommandDialog(root: HTMLElement, actions: CommandActions) {
  const bar = root.querySelector<HTMLElement>('.command-dialog')
  const form = bar?.querySelector<HTMLFormElement>('.command-form')
  if (!bar || !form) return
  const heading = bar.querySelector<HTMLElement>('.command-heading')!
  const step = bar.querySelector<HTMLElement>('.command-step')!
  const feedback = bar.querySelector<HTMLElement>('.construction-feedback')!
  const back = bar.querySelector<HTMLButtonElement>('.command-back')!
  const nameDivider = bar.querySelector<HTMLElement>('.command-name-divider')!
  const backDivider = bar.querySelector<HTMLElement>('.command-back-divider')!
  const status = bar.querySelector<HTMLElement>('.command-status')!
  const fields = bar.querySelector<HTMLElement>('.command-fields')!
  const method = bar.querySelector<HTMLSelectElement>('.command-method')!
  const submit = bar.querySelector<HTMLButtonElement>('.command-submit')!
  const error = bar.querySelector<HTMLElement>('.command-error')!
  const events = new AbortController(), options = { signal: events.signal }
  let fieldEvents = new AbortController()
  let anchor: HTMLElement | undefined
  let restoreSelection: (() => void) | undefined
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined
  let active = false
  let canBack = false
  const refreshVisibility = () => {
    bar.hidden = !active && !feedback.textContent
    heading.hidden = step.hidden = status.hidden = !active
    back.hidden = !active || !canBack
    nameDivider.hidden = !active
    backDivider.hidden = back.hidden
  }
  function clearFeedback() {
    clearTimeout(feedbackTimer)
    feedbackTimer = undefined
    feedback.textContent = ''
    refreshVisibility()
  }
  function cancel() { clearFeedback(); actions.cancel(); anchor?.focus(); restoreSelection?.() }
  form.addEventListener('submit', event => { event.preventDefault(); actions.submit() }, options)
  method.addEventListener('change', () => actions.method(Number(method.value)), options)
  bar.querySelector('.command-cancel')!.addEventListener('click', cancel, options)
  back.addEventListener('click', actions.back, options)
  bar.addEventListener('keydown', event => {
    if (!event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey && event.key === 'Escape') {
      event.preventDefault()
      if (canBack) actions.restart()
      else cancel()
    }
    if (active && !event.isComposing && !event.altKey && !event.shiftKey &&
      (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); actions.undo()
    }
    event.stopPropagation()
  }, options)
  return {
    open(button: HTMLElement) {
      anchor = button
      const text = button as HTMLInputElement
      const start = text.selectionStart, end = text.selectionEnd, direction = text.selectionDirection
      restoreSelection = typeof start === 'number' && typeof end === 'number' && typeof text.setSelectionRange === 'function' ?
        () => text.setSelectionRange(start, end, direction ?? undefined) : undefined
    },
    renderTool(state: ToolInputState) {
      active = state.mode !== 'pointer'
      canBack = !!state.canBack
      if (!active) clearFeedback()
      refreshVisibility()
      form.hidden = true
      heading.textContent = constructionTools[state.mode].label
      step.textContent = state.mode === 'pointer' ? '' : `Step ${state.inputs.length + 1}`
      status.style.color = constructionInputColor(state.inputs.length)
      status.textContent = toolStep(state)
      error.textContent = ''
    },
    render(state: CommandInputState | undefined) {
      fieldEvents.abort(); fieldEvents = new AbortController()
      fields.replaceChildren()
      active = !!state
      canBack = !!state?.canBack
      if (!active) clearFeedback()
      refreshVisibility()
      form.hidden = !state
      if (!state) return
      heading.textContent = commandName(state.command)
      error.textContent = ''
      if (state.restriction) { renderRestriction(bar, state, actions, fieldEvents.signal); return }
      method.hidden = true
      const spec = state.plans[state.plan], current = spec.fields[state.active]
      status.style.color = constructionInputColor(state.values.flat().length)
      const objects = spec.fields.reduce((count, field, i) => count + (field.kind === 'object' ? state.values[i].length : 0), 0)
      // Object selections precede value entry, even when signature arguments interleave them.
      const values = current?.kind === 'object' ? 0 : spec.fields.slice(0, Math.max(0, state.active)).filter(field => field.kind !== 'object').length
      step.textContent = `Step ${objects + values + 1}`
      submit.hidden = true
      if (current?.kind === 'side') {
        status.textContent = state.command === 'RegularPolygonByCenter' ? 'Click the side for the next vertex' : 'Click the side for the polygon'
      } else if (current?.kind === 'object') {
        const candidates = state.candidates ?? [state.plan]
        const types = [...new Set(candidates.flatMap(index => {
          const plan = state.plans[index]
          // Candidates share the selected prefix; only describe their next input.
          let remaining = state.values.reduce((count, values, i) => count + (spec.fields[i].kind === 'object' ? values.length : 0), 0)
          for (const field of plan.fields) {
            if (field.kind !== 'object') continue
            if (!remaining || field.multiple) return field.type.split(' | ')
            remaining--
          }
          return []
        }))]
        const named = /^(Start|Through|End|Center|Object|Translation vector|Point to constrain|Reference point|Other arm|First vertex|Next vertex|(?:First|Second|Third|Fourth) point)$/.test(current.label)
        const options = [...new Set(types.map(type => type === 'Region' || type === 'Polygon' ? 'polygon' : type.toLowerCase()))]
        const triangle = options.includes('polygon') && spec.fields.filter(field => field.type === 'Point').length >= 3
        const next = named ? current.label.toLowerCase() : triangle ? 'a vertex or triangle' : options.join(' or ')
        const ready = spec.fields.every((field, i) => field.kind === 'object' && state.values[i].length >= (field.multiple ? field.minimum ?? 0 : 1))
        status.textContent = ready ? 'Select another vertex or finish' : `Select ${next}`
        submit.hidden = !ready; submit.textContent = 'Finish'
      } else if (current) {
        status.textContent = ''
        const label = bar.ownerDocument.createElement('label'); label.textContent = current.label
        const input = bar.ownerDocument.createElement('input')
        input.type = current.kind === 'number' ? 'number' : 'text'
        input.step = current.type === 'Integer' ? '1' : 'any'
        if (current.range) { input.min = String(current.range.min); input.max = String(current.range.max) }
        input.autocomplete = 'off'; input.spellcheck = false
        input.setAttribute('data-field', String(state.active)); input.setAttribute('aria-label', current.label)
        input.value = state.values[state.active][0] ?? ''
        function updateTip() {
          status.textContent = state!.command === 'TriangleCenter' && input.value.trim() ? triangleCenterLabel(Number(input.value)) ?? '' : ''
        }
        input.addEventListener('input', () => { error.textContent = ''; actions.value(state.active, input.value); updateTip() }, { signal: fieldEvents.signal })
        updateTip()
        label.append(input); fields.append(label)
        if (current.kind === 'equation') bindCodeInput(input, fieldEvents.signal)
        submit.hidden = false; submit.textContent = spec.fields.slice(state.active + 1).some(field => field.kind !== 'object') ? 'Next' : 'Create'
        input.focus()
      } else {
        status.textContent = ''; submit.hidden = false; submit.textContent = 'Create'
      }
    },
    error(message: string) { error.textContent = message },
    clearFeedback,
    confirm(message: string) {
      clearFeedback()
      feedback.textContent = message
      refreshVisibility()
      feedbackTimer = setTimeout(clearFeedback, 3000)
    },
    dispose() { clearFeedback(); events.abort(); fieldEvents.abort(); bar.hidden = true; anchor = undefined; restoreSelection = undefined },
  }
}
