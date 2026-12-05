/* Inline construction value with validation, live previews, and cancellable focus. */

import { bindConstructionKeys } from '../construction-keys'

export function createNumberInput(element: HTMLElement, onChange: (value: number | undefined) => void,
  onSubmit: (value: number) => void, onCancel: () => void, onUndo: () => void) {
  const events = new AbortController()
  const options = { signal: events.signal }
  const form = element.querySelector<HTMLFormElement>('form')!
  const label = element.querySelector<HTMLElement>('label')!
  const input = element.querySelector<HTMLInputElement>('input')!
  const error = element.querySelector<HTMLElement>('[role="status"]')!
  const cancel = element.querySelector<HTMLButtonElement>('.number-cancel')!
  let positive = false

  function value(): number | undefined {
    const number = input.value.trim() ? Number(input.value) : NaN
    return Number.isFinite(number) && (positive ? number > 0 : number >= 0) ? number : undefined
  }
  input.addEventListener('input', () => { error.textContent = ''; input.setAttribute('aria-invalid', 'false'); onChange(value()) }, options)
  form.addEventListener('submit', event => {
    event.preventDefault()
    const number = value()
    if (number === undefined) {
      error.textContent = positive ? 'Enter a finite length greater than zero.' : 'Enter a finite nonnegative radius.'
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return
    }
    onSubmit(number)
  }, options)
  cancel.addEventListener('click', onCancel, options)
  bindConstructionKeys(element, { escape: onCancel, undo: onUndo }, events.signal)
  function close() {
    element.hidden = true
  }
  return {
    get isOpen() { return !element.hidden },
    open(title: string, strictlyPositive: boolean) {
      close()
      positive = strictlyPositive
      label.textContent = title
      input.value = ''
      input.setAttribute('aria-invalid', 'false')
      error.textContent = ''
      element.hidden = false
      input.focus()
    },
    close,
    dispose() { close(); events.abort() },
  }
}
