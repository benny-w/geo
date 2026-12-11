/* Evaluates expression syntax; function dispatch and validation live in builtins.ts. */
import { errors } from '../errors'
import { finite } from './arithmetic'
import { binaryValue, unaryValue } from './value-arithmetic'
import { callBuiltin, numeric, type CallContext, type PointResolver, type SliderResolver } from './builtins'
import type { Expression } from './parser'
import type { Value } from './types'
import { numberValue } from './values'
import type { Constructions } from './constructions'
import { pointPairValue, resolveVariable } from './distance-shorthand'
import { homogeneous } from '../geometry/projective'
import { complexNumber, coordinate, cpPointValue, isComplexDomain, promote, scalar } from './projective-values'

export interface EvaluationScope {
  constructions?: Constructions
  key: string
  constants?: Map<Expression, Value>
  dynamic?: ReadonlySet<Expression>
  identifyCenter?: CallContext['identifyCenter']
  definitionName?: string
}

export function evaluateExpression(expression: Expression, lookup: (name: string) => Value, resolvePoint?: PointResolver, resolveSlider?: SliderResolver,
  scope?: EvaluationScope): Value {
  const cached = scope?.constants?.get(expression)
  if (cached) return cached
  const value = evaluateNode(expression, lookup, resolvePoint, resolveSlider, scope)
  if (scope?.constants && !scope.dynamic?.has(expression)) scope.constants.set(expression, value)
  return value
}

function evaluateNode(expression: Expression, lookup: (name: string) => Value, resolvePoint?: PointResolver, resolveSlider?: SliderResolver,
  scope?: EvaluationScope): Value {
  const evaluate = (child: Expression, part: string, bindings?: ReadonlyMap<string, Value>) => evaluateExpression(child,
    bindings ? name => bindings.get(name) ?? lookup(name) : lookup, undefined, undefined,
    scope ? { ...scope, key: `${scope.key}/${part}`, definitionName: undefined,
      // Candidate conditions have local values and must not reuse constants or
      // publish incidental constructions and branch history to the document.
      ...(bindings ? { constants: undefined, constructions: scope.constructions?.fork(new Set()) } : {}) } : undefined)
  const pair = (left: Extract<Value, { kind: 'point' }>, right: Extract<Value, { kind: 'point' }>) =>
    pointPairValue(left, right, scope?.constructions, scope?.key)
  switch (expression.kind) {
    case 'number': return { kind: 'number', value: finite(expression.value) }
    case 'variable': return resolveVariable(expression.name, lookup, pair)
    case 'list': {
      const value: Value = { kind:'list',items:expression.items.map((item,i) => evaluate(item,`item${i}`)) }
      return isComplexDomain(value) ? promote(value) : value
    }
    case 'index': {
      const object = evaluate(expression.object, 'object')
      if (object.kind !== 'list' && object.kind !== 'polygon') throw errors.listRequired()
      const items = object.kind === 'list' ? object.items : [...object.edges, object.region]
      const rawIndex = evaluate(expression.index, 'index')
      const index = numberValue(rawIndex) ?? rawIndex
      if (index.kind !== 'number' || !Number.isInteger(index.value)) throw errors.listIndexInteger()
      if (index.value < 0 || index.value >= items.length) throw errors.listIndexBounds()
      return items[index.value]
    }
    case 'point': {
      const x = evaluate(expression.x,'x'), y = evaluate(expression.y,'y')
      return isComplexDomain(x) || isComplexDomain(y) ? cpPointValue(homogeneous(scalar(x),scalar(y))) :
        { kind: 'point', point: { x: numeric(x),y: numeric(y) } }
    }
    case 'member': {
      const object = evaluate(expression.object, 'object')
      if (object.kind === 'number' && object.complex && (expression.name === 're' || expression.name === 'im')) return complexNumber({re:object.complex[expression.name],im:0})
      if (object.kind !== 'point') throw errors.pointRequired()
      if (object.point.cp) return complexNumber(coordinate(object.point.cp,expression.name))
      if (expression.name !== 'x' && expression.name !== 'y') throw errors.unknownCoordinate(expression.name)
      return { kind: 'number', value: object.point[expression.name] }
    }
    case 'unary': return unaryValue(expression.operator, evaluate(expression.operand, 'operand'))
    case 'binary': {
      const left = evaluate(expression.left, 'left'), right = evaluate(expression.right, 'right')
      // Implicit point pairs retain line/distance shorthand after generated
      // definitions substitute point expressions. Explicit multiplication stays invalid.
      if (expression.implicit && left.kind === 'point' && right.kind === 'point') return pair(left, right)
      return binaryValue(expression.operator, left, right,scope?.constructions?z=>scope.constructions!.squareRoot(z,`${scope.key}/angle`):undefined)
    }
    case 'string': throw errors.stringOutsideGraph()
    case 'call': {
      // Graph resolves coordinate expressions from its prepared equation AST,
      // outside the ordinary argument list. Give each access its own stable path.
      let coordinate = 0
      return callBuiltin(expression, {
        evaluate: (argument, bindings) => {
          const index = expression.arguments.indexOf(argument)
          return evaluate(argument, index < 0 ? `coordinate${coordinate++}` : `arg${index}`, bindings)
        },
        lookup: name => resolveVariable(name, lookup, pair), resolvePoint, resolveSlider, ...scope,
      })
    }
  }
}
