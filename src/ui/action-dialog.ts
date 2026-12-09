/* Small naming and confirmation forms share markup, validation, and modal lifecycle. */
export interface ActionRequest {
  title: string
  message?: string
  action: string
  input?: { label: string; value: string; requiredMessage: string; maxLength?: number }
}

export type ConfirmAction = (request: { title: string; message: string; action: string }, trigger: HTMLElement) => Promise<boolean>

let nextId = 0

export function createActionDialog(root: HTMLElement) {
  const events = new AbortController(), options = { signal: events.signal }
  let dialog: HTMLDialogElement | undefined
  let field: HTMLInputElement
  let error: HTMLElement
  let cancel: HTMLButtonElement
  let pending: { request: ActionRequest; trigger: HTMLElement; resolve: (value: string | undefined) => void } | undefined

  function finish(value?: string, restoreFocus = true) {
    const previous = pending
    pending = undefined
    if (!previous) return
    dialog?.close()
    if (restoreFocus && previous.trigger.isConnected !== false) previous.trigger.focus()
    previous.resolve(value)
  }

  function prepare() {
    if (dialog) return dialog
    const template = root.querySelector<HTMLTemplateElement>('#ui-action-dialog-template')!
    dialog = template.content.firstElementChild!.cloneNode(true) as HTMLDialogElement
    const id = `ui-action-${++nextId}`
    for (const name of ['title', 'message', 'error']) dialog.querySelector<HTMLElement>(`.ui-action-${name}`)!.id = `${id}-${name}`
    dialog.setAttribute('aria-labelledby', `${id}-title`)
    dialog.setAttribute('aria-describedby', `${id}-message`)
    root.append(dialog)
    field = dialog.querySelector<HTMLInputElement>('.ui-action-input')!
    field.setAttribute('aria-describedby', `${id}-error`)
    error = dialog.querySelector<HTMLElement>('.ui-action-error')!
    cancel = dialog.querySelector<HTMLButtonElement>('.ui-action-cancel')!
    dialog.querySelector('.ui-action-close')!.addEventListener('click', () => finish(), options)
    cancel.addEventListener('click', () => finish(), options)
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish() }, options)
    dialog.addEventListener('close', () => { if (!dialog?.open) finish() }, options)
    dialog.addEventListener('keydown', event => {
      event.stopPropagation()
      if (event.isComposing) {
        if (event.key === 'Enter' || event.key === 'Escape') event.preventDefault()
        return
      }
      if (event.key === 'Escape') { event.preventDefault(); finish() }
    }, options)
    field.addEventListener('input', () => { error.hidden = true; error.textContent = ''; field.setAttribute('aria-invalid', 'false') }, options)
    dialog.querySelector('form')!.addEventListener('submit', event => {
      event.preventDefault()
      if (!pending) return
      const { input } = pending.request
      const value = input ? field.value.trim() : ''
      const message = input && (!value ? input.requiredMessage : input.maxLength && value.length > input.maxLength ?
        `Use ${input.maxLength} characters or fewer.` : undefined)
      if (message) {
        error.textContent = message
        error.hidden = false
        field.setAttribute('aria-invalid', 'true')
        field.focus()
      } else finish(value)
    }, options)
    return dialog
  }

  function request(request: ActionRequest, trigger: HTMLElement): Promise<string | undefined> {
    if (events.signal.aborted || pending) return Promise.resolve(undefined)
    const element = prepare()
    element.querySelector<HTMLElement>('.ui-action-title')!.textContent = request.title
    const message = element.querySelector<HTMLElement>('.ui-action-message')!
    message.textContent = request.message ?? ''
    message.hidden = !request.message
    const label = element.querySelector<HTMLElement>('.ui-action-field')!
    label.hidden = !request.input
    element.querySelector<HTMLElement>('.ui-action-label')!.textContent = request.input?.label ?? ''
    field.value = request.input?.value ?? ''
    field.maxLength = request.input?.maxLength ?? 524288
    field.setAttribute('aria-invalid', 'false')
    error.hidden = true
    error.textContent = ''
    element.querySelector<HTMLButtonElement>('.ui-action-submit')!.textContent = request.action
    return new Promise(resolve => {
      pending = { request, trigger, resolve }
      element.showModal()
      if (request.input) { field.focus(); field.select() } else cancel.focus()
    })
  }

  const confirm: ConfirmAction = async (options, trigger) => await request(options, trigger) !== undefined
  return {
    request, confirm,
    close(restoreFocus = true) { finish(undefined, restoreFocus) },
    dispose() { finish(undefined, false); events.abort(); dialog?.remove() },
  }
}
