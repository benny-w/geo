/* Owns the object-name form; the canvas menu owns positioning and dismissal. */
export function createObjectRename(form: HTMLFormElement, callbacks: {
  submit(name: string, updateLabel: boolean): string | undefined
  close(): void
}) {
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  const name = form.querySelector<HTMLInputElement>('.object-rename-name')!
  const label = form.querySelector<HTMLInputElement>('.object-rename-label')!
  const labelToggle = form.querySelector<HTMLElement>('.object-rename-toggle')!
  const error = form.querySelector<HTMLElement>('.object-rename-error')!
  form.addEventListener('submit', event => {
    event.preventDefault()
    const message = callbacks.submit(name.value, labelToggle.hidden === true || label.checked)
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
    open(value: string, labelsDiffer: boolean) {
      form.hidden = false
      name.value = value
      label.checked = true
      labelToggle.hidden = !labelsDiffer
      error.hidden = true
      name.setAttribute('aria-invalid', 'false')
      name.focus({ preventScroll: true })
      name.select()
    },
    close() { form.hidden = true },
    dispose() { lifetime.abort() },
  }
}
