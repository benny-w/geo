/* Accepted function overloads for editor hints; validation stays with the built-ins. */
import { functionCatalog, type Overloads } from './function-catalog'
import { canonicalFunction, languagePreferences } from './preferences'
import { builtinFunctionAliases, canonicalBuiltinFunction, functionAlias } from './function-aliases'
import { tokenize } from './tokens'
import { commentStart } from './comments'
import { triangleCenterInputHint } from './triangle-center-help'

export function functionOverloads(name: string): Overloads {
  const resolved = canonicalFunction(name)
  if (Object.hasOwn(builtinFunctionAliases, resolved) && !functionAlias(resolved, languagePreferences.aliases)) return []
  const canonical = canonicalBuiltinFunction(resolved)
  return Object.hasOwn(functionCatalog, canonical) ? functionCatalog[canonical] : []
}

export function functionSignatures(name: string): string[] {
  return functionOverloads(name).map(types => `${name}(${types.map(type => type.endsWith('…') ? `[<${type.slice(0, -1)}>, …]` : `<${type}>`).join(', ')})`)
}

export interface SignatureHelp { name: string; signatures: string[]; atName: boolean; tip?: string }
export function functionSignatureHelp(source: string, start: number, end = start): SignatureHelp | undefined {
  if (start !== end) return
  // Source rows are independent, including rows with unfinished parentheses.
  const rowStart = source.lastIndexOf('\n', start - 1) + 1
  const before = source.slice(rowStart, start)
  if (commentStart(before) < before.length) return
  let tokens
  try { tokens = tokenize(before).slice(0, -1) } catch { return }
  const last = tokens.at(-1)
  if (last?.kind === 'name' && last.column - 1 + last.text.length === before.length &&
    !/[A-Za-z_0-9'{}]/.test(source[start] ?? '') &&
    !/[.'{}^]/.test(before[last.column - 2] ?? '') && !/^\s*=(?!=)/.test(source.slice(start))) {
    const overloads = functionSignatures(last.text)
    if (overloads.length) return { name: last.text, signatures: overloads, atName: true }
  }
  const stack: { closer: string; name?: string }[] = []
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.kind !== 'symbol') continue
    if (token.text === '(' || token.text === '[') {
      const previous = tokens[index - 1]
      stack.push({ closer: token.text === '(' ? ')' : ']',
        name: token.text === '(' && previous?.kind === 'name' && functionSignatures(previous.text).length ? previous.text : undefined })
    } else if (token.text === ')' || token.text === ']') {
      if (stack.pop()?.closer !== token.text) return
    }
  }
  const name = stack.findLast(frame => frame.name)?.name
  const tip = triangleCenterInputHint(before)
  return name || tip ? { name: name ?? 'TriangleCenter', signatures: name ? functionSignatures(name) : [], atName: false, ...(tip ? { tip } : {}) } : undefined
}
