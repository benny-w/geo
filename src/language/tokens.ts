/*
 * Splits language source into tokens with source columns.
 * tokenize() recognizes numbers, names, quoted strings, and symbols, appends an end
 * token, and reports malformed strings or unexpected characters.
 */
import { errors } from '../errors'
import { nameAtStart } from './names'
export interface Token {
  kind: 'number' | 'name' | 'string' | 'symbol' | 'end'
  text: string
  column: number
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let offset = 0
  while (offset < source.length) {
    const rest = source.slice(offset)
    if (/^\s/.test(rest)) { offset++; continue }
    if (rest.startsWith('//')) {
      const newline = source.indexOf('\n', offset)
      offset = newline < 0 ? source.length : newline
      continue
    }
    const column = offset + 1
    const number = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
    const name = rest.match(nameAtStart)
    if (number) {
      tokens.push({ kind: 'number', text: number[0], column })
      offset += number[0].length
    } else if (name) {
      tokens.push({ kind: 'name', text: name[0], column })
      offset += name[0].length
    } else if (rest[0] === '"') {
      const match = rest.match(/^"(?:[^"\\\r\n]|\\[^\r\n])*"/)
      if (!match) throw errors.unterminatedString(column)
      let text: string
      try { text = JSON.parse(match[0]) }
      catch { throw errors.invalidStringEscape(column) }
      tokens.push({ kind: 'string', text, column })
      offset += match[0].length
    } else if (rest.startsWith('&&')) {
      tokens.push({ kind: 'symbol', text: '&&', column })
      offset += 2
    } else if ('|!+-*/^(),=<>.[]'.includes(rest[0])) {
      const text = /^[!<>=]=/.test(rest) ? rest.slice(0, 2) : rest[0]
      tokens.push({ kind: 'symbol', text, column })
      offset += text.length
    } else {
      throw errors.unexpectedCharacter(rest[0], column)
    }
  }
  tokens.push({ kind: 'end', text: '', column: source.length + 1 })
  return tokens
}
