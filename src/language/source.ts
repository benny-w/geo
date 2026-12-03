/* Serializes retained expressions for generated construction definitions. */
import type { Expression } from './parser'

export function expressionSource(expression: Expression): string {
  const source = expressionSource
  switch (expression.kind) {
    case 'number': return String(expression.value)
    case 'string': return JSON.stringify(expression.value)
    case 'variable': return expression.name
    case 'point': return `(${source(expression.x)},${source(expression.y)})`
    case 'unary': return `(${expression.operator}${source(expression.operand)})`
    case 'binary': return `(${source(expression.left)}${expression.implicit ? ' ' : expression.operator}${source(expression.right)})`
    case 'member': return `(${source(expression.object)}).${expression.name}`
    case 'index': return `${source(expression.object)}[${source(expression.index)}]`
    case 'list': return `[${expression.items.map(source).join(',')}]`
    case 'call': return `${expression.name}(${expression.arguments.map(source).join(',')})`
  }
}
