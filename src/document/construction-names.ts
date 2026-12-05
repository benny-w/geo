/* Conventional point names for triangle-center tool outputs. */
import type { Expression } from '../language/parser'

export function triangleCenterName(expression: Expression, used: ReadonlySet<string>): string | undefined {
  if (expression.kind !== 'call') return undefined
  const { name, arguments: inputs } = expression
  let first: string
  let vertexSuffix = ''
  switch (name) {
    case 'Circumcenter': first = 'O'; break
    case 'Incenter': first = 'I'; break
    case 'Orthocenter': first = 'H'; break
    case 'Excenter': {
      first = 'I'
      const vertex = inputs[inputs.length === 2 ? 1 : 0]
      vertexSuffix = `_${vertex?.kind === 'variable' ? vertex.name.toLowerCase() : 'a'}`
      break
    }
    default: return undefined
  }
  for (let index = 0; ; index++) {
    const offset = first.charCodeAt(0) - 65 + index
    const letter = name === 'Orthocenter' ? first : String.fromCharCode(65 + offset % 26)
    const number = name === 'Orthocenter' ? index : Math.floor(offset / 26)
    const candidate = `${letter}${number ? `_${number}` : ''}${vertexSuffix}`
    if (!used.has(candidate)) return candidate
  }
}
