/* Edits all active function aliases, including removable default spellings. */
import { commandName } from '../../settings/command-names'
import { isMenuFunction } from '../../language/function-catalog'
import { canonicalFunctionNames } from '../../language/builtins'
import { builtinFunctionAliases, configuredFunctionAliases } from '../../language/function-aliases'
import { aliasError, getSettings, type Settings } from '../../settings/model'
import { functionTooltip } from '../../settings/toolbar'
import { createHelpButton } from '../tooltip'

export function createAliasSettings(root: HTMLElement, commit: (next: Settings) => boolean,
  message: (text: string, error?: boolean) => void) {
  const doc = root.ownerDocument
  const events = new AbortController(), options = { signal: events.signal }
  let rowEvents = new AbortController()
  const list = root.querySelector<HTMLElement>('.settings-aliases')!
  const search = root.querySelector<HTMLInputElement>('.settings-alias-search')!
  let inputs: { name: string; input: HTMLInputElement; row: HTMLElement }[] = []

  function filter() {
    const text = search.value.trim().toLowerCase()
    for (const entry of inputs) entry.row.hidden = !`${commandName(entry.name)} ${entry.name} ${entry.input.value}`.toLowerCase().includes(text)
  }
  function render() {
    rowEvents.abort(); rowEvents = new AbortController()
    const settings = getSettings()
    const configured = configuredFunctionAliases(settings.aliases, settings.disabledBuiltinAliases)
    inputs = canonicalFunctionNames.filter(isMenuFunction).map(name => {
      const row = doc.createElement('div'); row.className = 'settings-alias-row'
      const title = doc.createElement('span'); title.textContent = commandName(name)
      title.append(createHelpButton(doc, commandName(name), functionTooltip(name)))
      const input = doc.createElement('input'); input.type = 'text'; input.spellcheck = false
      input.setAttribute('aria-label', `Aliases for ${commandName(name)}`)
      input.value = Object.entries(configured).filter(([, target]) => target === name).map(([alias]) => alias).join(', ')
      input.addEventListener('input', save, { signal: rowEvents.signal })
      const command = doc.createElement('code'); command.textContent = name
      row.append(title, command, input)
      return { name, row, input }
    })
    list.replaceChildren(...inputs.map(entry => entry.row))
    filter()
  }
  search.addEventListener('input', filter, options)
  function save() {
    const settings = getSettings()
    const configured: Record<string, string> = Object.fromEntries(Object.entries(configuredFunctionAliases(settings.aliases, settings.disabledBuiltinAliases)).filter(([, name]) => !isMenuFunction(name)))
    const seen = new Set(Object.keys(configured).map(alias => alias.toLowerCase()))
    for (const { name, input } of inputs) for (const alias of input.value.split(',').map(value => value.trim()).filter(Boolean)) {
      if (seen.has(alias.toLowerCase())) { message(`Duplicate alias: ${alias}`, true); return }
      seen.add(alias.toLowerCase())
      Object.defineProperty(configured, alias, { value: name, enumerable: true, configurable: true, writable: true })
    }
    const error = aliasError(configured)
    if (error) { message(error, true); return }
    const next: Settings = structuredClone(getSettings())
    next.disabledBuiltinAliases = Object.entries(builtinFunctionAliases).filter(([alias, target]) => configured[alias] !== target).map(([alias]) => alias)
    next.aliases = Object.fromEntries(Object.entries(configured).filter(([alias, target]) => builtinFunctionAliases[alias] !== target))
    commit(next)
  }
  return { render, dispose() { events.abort(); rowEvents.abort() } }
}
