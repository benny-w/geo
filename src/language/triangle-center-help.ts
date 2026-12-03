/* Recognizes literal ETC indices in unfinished calls. */
import { triangleCenterLabel } from '../geometry/triangle-center-names'
import { canonicalFunction } from './preferences'
import { tokenize } from './tokens'

export function triangleCenterInputHint(source: string): string | undefined {
  let tokens
  try { tokens = tokenize(source).slice(0, -1) } catch { return }
  const stack: { closer: string; center: boolean; arguments: number; start: number }[] = []
  let hint: string | undefined
  function label(frame: typeof stack[number], end: number): string | undefined {
    if (!frame.center || frame.arguments !== 1 && frame.arguments !== 3) return
    const text = source.slice(frame.start, end).trim()
    // Do not label a prefix of an expression, variable, or nested call as an index.
    if (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return
    return triangleCenterLabel(Number(text))
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token.kind !== 'symbol') continue
    if (token.text === '(' || token.text === '[') {
      const previous = tokens[i - 1]
      stack.push({ closer: token.text === '(' ? ')' : ']',
        center: token.text === '(' && previous?.kind === 'name' && canonicalFunction(previous.text) === 'TriangleCenter',
        arguments: 0, start: token.column })
    } else if (token.text === ',') {
      const frame = stack.at(-1)
      if (frame) { frame.arguments++; frame.start = token.column }
    } else if (token.text === ')' || token.text === ']') {
      const frame = stack.pop()
      if (!frame || frame.closer !== token.text) return
      hint = label(frame, token.column - 1)
    } else hint = undefined
  }
  const frame = stack.at(-1)
  return frame ? label(frame, source.length) : hint
}
