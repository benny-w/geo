/* Owns the object-name form; the canvas menu owns positioning and dismissal. */
export function createObjectRename(form: HTMLFormElement, callbacks: {
  submit(name: string, label?: string): string | undefined
  close(): void
}) {
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  const name = form.querySelector<HTMLInputElement>('.object-rename-name')!
  const label = form.querySelector<HTMLInputElement>('.object-rename-label')!
  const labelField = form.querySelector<HTMLElement>('.object-rename-label-field')!
  const error = form.querySelector<HTMLElement>('.object-rename-error')!
  form.addEventListener('submit', event => {
    event.preventDefault()
    const message = callbacks.submit(name.value, labelField.hidden ? undefined : label.value)
    if (message) {
      error.textContent = message
      error.hidden = false
      name.setAttribute('aria-invalid', 'true')
      name.focus()
    } else callbacks.close()
  }, options)
  name.addEventListener('input', () => {
    error.hidden = true
    name.setAttribute('aria-invalid', 'false')
  }, options)
  form.querySelector('.object-rename-cancel')!.addEventListener('click', callbacks.close, options)
  return {
    open(value: string, labelText?: string) {
      form.hidden = false
      name.value = value
      label.value = labelText ?? ''
      labelField.hidden = labelText === undefined
      error.hidden = true
      name.setAttribute('aria-invalid', 'false')
      name.focus({ preventScroll: true })
      name.select()
    },
    close() { form.hidden = true },
    dispose() { lifetime.abort() },
  }
}
