/* Rewrites variable references, including Graph equations and quoted restrictions. */
import { canonicalFunction } from './preferences'
import { assignmentNames } from './parser'
import { tokenize } from './tokens'
import { distanceNamePairs } from './distance-shorthand'

// Token positions preserve spacing and distinguish variables from members and calls.
function renameRow(source: string, replacements: ReadonlyMap<string, string>, expression: boolean,
  definitions: ReadonlySet<string>, points?: ReadonlySet<string>): string {
  let tokens
  try { tokens = tokenize(expression ? source.replaceAll('²', '^') : source) }
  catch { return source }
  const expressionStart = !expression && assignmentNames(source).length ? source.indexOf('=') + 1 : 0
  const scopes: { call?: string; argument: number }[] = []
  const edits: { start: number; end: number; text: string }[] = []
  tokens.forEach((token, index) => {
    const start = token.column - 1
    const before = tokens[index - 1]
    const after = tokens[index + 1]
    if (start < expressionStart) return
    if (token.kind === 'name' && replacements.has(token.text) && before?.text !== '.' && after?.text !== '(') {
      edits.push({ start, end: start + token.text.length, text: replacements.get(token.text)! })
    } else if (points && token.kind === 'name' && before?.text !== '.' && after?.text !== '(' && !definitions.has(token.text)) {
      const pairs = distanceNamePairs(token.text).filter(pair => pair.every(name => points.has(name)))
      if (pairs.length === 1 && pairs[0].some(name => replacements.has(name))) {
        const names = pairs[0].map(name => replacements.get(name) ?? name)
        edits.push({ start, end: start + token.text.length,
          text: `(${names.join(' ')})` })
      }
    }
    if (token.kind === 'string') {
      const scope = scopes.at(-1)
      if (scope?.call === 'Graph' && scope.argument === 0 || scope?.call === 'Restrict' && scope.argument === 1) {
        const renamed = renameRow(token.text, replacements, true, definitions, points)
        if (renamed !== token.text) {
          const raw = source.slice(start).match(/^"(?:[^"\\\r\n]|\\[^\r\n])*"/)![0]
          edits.push({ start, end: start + raw.length, text: JSON.stringify(renamed) })
        }
      }
    }
    if (token.kind !== 'symbol') return
    if (token.text === '(' || token.text === '[') {
      scopes.push({ call: token.text === '(' && before?.kind === 'name' ? canonicalFunction(before.text) : undefined, argument: 0 })
    } else if (token.text === ')' || token.text === ']') scopes.pop()
    else if (token.text === ',' && scopes.length) scopes.at(-1)!.argument++
  })
  for (const edit of edits.reverse()) source = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
  return source
}

export function renameReferences(source: string, previous: string, next: string, points?: ReadonlySet<string>): string {
  return renameVariableReferences(source, new Map([[previous, next]]), points)
}

export function renameVariableReferences(source: string, replacements: ReadonlyMap<string, string>, points?: ReadonlySet<string>): string {
  if (!replacements.size) return source
  const definitions = new Set(source.split('\n').flatMap(assignmentNames))
  return source.split('\n').map(row => renameRow(row, replacements, false, definitions, points)).join('\n')
}

// Rename a program simultaneously, including multiple assignment targets.
export function renameSymbols(source: string, replacements: ReadonlyMap<string, string>, points?: ReadonlySet<string>): string {
  const definitions = new Set(source.split('\n').flatMap(assignmentNames))
  return source.split('\n').map(row => {
    let renamed = renameRow(row, replacements, false, definitions, points)
    if (!assignmentNames(row).length) return renamed
    const prefix = row.slice(0, row.indexOf('='))
    for (const token of tokenize(prefix).reverse()) {
      const next = replacements.get(token.text)
      if (token.kind !== 'name' || !next) continue
      const start = token.column - 1
      renamed = renamed.slice(0, start) + next + renamed.slice(start + token.text.length)
    }
    return renamed
  }).join('\n')
}

// Generated constructions can substitute expressions without creating alias definitions.
export function rewriteExpressionReferences(source: string, replacements: ReadonlyMap<string, string>,
  definitions: ReadonlySet<string>, points?: ReadonlySet<string>): string {
  return renameRow(source, replacements, true, definitions, points)
}
