/* Editor completion and argument help for short construction expressions. */
import { bindSuggestions } from './editor/suggestions'
import { getSettings, subscribeSettings } from '../settings/model'

let nextId = 0
export function bindCodeInput(input: HTMLInputElement, signal: AbortSignal) {
  input.classList.add('code-input')
  const popup = input.ownerDocument.createElement('div')
  popup.className = 'function-suggestions ui-popup'
  popup.id = `construction-suggestions-${++nextId}`
  popup.hidden = true
  input.ownerDocument.body.append(popup)
  const suggestions = bindSuggestions(input, popup, () => getSettings().editor.suggestions)
  const unsubscribe = subscribeSettings(() => suggestions.refresh())
  signal.addEventListener('abort', () => { unsubscribe(); suggestions.dispose(); popup.remove() }, { once: true })
}
