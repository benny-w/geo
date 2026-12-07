/* Function-name completion ranges; quoted text and assignment targets are excluded. */
import { isMenuFunction } from './function-catalog'
import { canonicalFunctionNames } from './builtins'
import { languagePreferences } from './preferences'
import { tokenize } from './tokens'
import { commentStart } from './comments'

export interface FunctionSuggestions { start: number; end: number; names: string[] }
export function functionSuggestions(source: string, start: number, end = start): FunctionSuggestions | undefined {
  if (start !== end) return
  const before = source.slice(0, start)
  const row = before.slice(before.lastIndexOf('\n') + 1)
  if (commentStart(row) < row.length) return
  const word = before.match(/[A-Za-z_][A-Za-z_0-9]*$/)?.[0]
  if (!word) return
  const offset = start - word.length
  if (/[.'{}^]/.test(source[offset - 1] ?? '')) return
  try {
    const tokens = tokenize(before.slice(before.lastIndexOf('\n') + 1))
    if (tokens.at(-2)?.kind !== 'name') return
  } catch { return }
  const suffix = source.slice(start).match(/^[A-Za-z_0-9]*/)?.[0] ?? ''
  const tail = source.slice(start + suffix.length)
  if (/^\s*=(?!=)/.test(tail)) return
  const prefix = word.toLowerCase()
  const names = [...canonicalFunctionNames, ...Object.keys(languagePreferences.aliases)]
    .filter(name => isMenuFunction(languagePreferences.aliases[name] ?? name) && name.toLowerCase().startsWith(prefix) && name !== word + suffix)
    .sort((a, b) => Number(b.startsWith(word)) - Number(a.startsWith(word)) || a.length - b.length || a.localeCompare(b))
    .slice(0, 5)
  return names.length ? { start: offset, end: start + suffix.length, names } : undefined
}
