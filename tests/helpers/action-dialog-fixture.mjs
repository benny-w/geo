/* Action-dialog markup and native modal lifecycle for DOM interaction fixtures. */
export function actionDialogFixture(document) {
  const dialogs = []
  function makeDialog() {
    const dialog = document.createElement('dialog')
    dialog.className = 'ui-action-dialog ui-controls ui-dialog'
    dialog.showModal = () => { dialog.open = true }
    dialog.close = () => {
      if (!dialog.open) return
      dialog.open = false
      dialog.dispatchEvent(new Event('close'))
    }
    const form = document.createElement('form')
    for (const [tag, name] of [['h2', 'title'], ['p', 'message'], ['label', 'field'], ['span', 'label'],
      ['input', 'input'], ['output', 'error'], ['button', 'close'], ['button', 'cancel'], ['button', 'submit']]) {
      const element = document.createElement(tag)
      element.className = `ui-action-${name}`
      form.append(element)
    }
    dialog.append(form)
    dialogs.push(dialog)
    return dialog
  }
  const template = { content: { firstElementChild: { cloneNode: makeDialog } } }
  return {
    template, dialogs,
    get dialog() { return dialogs.at(-1) },
    install(root) {
      const query = root.querySelector.bind(root)
      root.querySelector = selector => selector === '#ui-action-dialog-template' ? template : query(selector)
      if (!root.append) root.append = element => document.body.append(element)
    },
  }
}
