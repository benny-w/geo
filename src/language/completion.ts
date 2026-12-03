/* Finds an append-only bracket suffix, ignoring quoted strings and rejecting mismatches. */
import { tokenize } from './tokens'

export function closingBrackets(source: string): string {
  const stack: string[] = []
  try {
    for (const token of tokenize(source)) {
      if (token.kind !== 'symbol') continue
      if (token.text === '(') stack.push(')')
      else if (token.text === '[') stack.push(']')
      else if (token.text === ')' || token.text === ']') {
        if (stack.pop() !== token.text) return ''
      }
    }
  } catch { return '' }
  return stack.reverse().join('')
}
