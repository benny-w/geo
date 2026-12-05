/*
 * Registers built-ins, derives reserved names, and dispatches calls with arity checks.
 * Ordinary built-ins receive evaluated values. Graph, Point, Slider, and IdentifyCenter
 * receive call context for prepared syntax, owned inputs, and isolated program trials.
 */
import { createError, errors } from '../errors'
import { closestPoint } from '../geometry/projection'
import { parameterizeEquation } from '../geometry/parameterization'
import type { Point } from '../geometry/types'
import { builtinFunctionName } from './function-catalog'
import { languagePreferences } from './preferences'
import { builtinFunctionAliases, canonicalBuiltinFunction, functionAlias } from './function-aliases'
import { squareRoot } from './arithmetic'
import { geometryFunctions } from './builtins/geometry'
import { transformationFunctions } from './builtins/transformations'
import { conditionFunctions } from './builtins/conditions'
import { trigonometryFunctions } from './builtins/trigonometry'
import { curveValue, numberValue } from './values'
import { graphEquation } from './graph'
import type { Expression } from './parser'
import type { Value } from './types'
import { sliderRange, sliderValue, type SliderRange } from './slider'
import type { Constructions } from './constructions'

export type PointResolver = (curve?: Extract<Value, { kind: 'curve' }>) => Point
export type SliderResolver = (range: SliderRange) => number
type Call = Extract<Expression, { kind: 'call' }>
export interface CallContext {
  evaluate: (expression: Expression, bindings?: ReadonlyMap<string, Value>) => Value
  lookup: (name: string) => Value
  resolvePoint?: PointResolver
  resolveSlider?: SliderResolver
  constructions?: Constructions
  key?: string
  definitionName?: string
  identifyCenter?: (call: Call) => number
}

type Signature = {
  argumentError: () => Error
} & ({ arities: readonly number[]; minArguments?: never } | { arities?: never; minArguments: number })

export type BuiltinFunction = Signature & (
  | { evaluate: (args: readonly Value[], context: CallContext) => Value; evaluateCall?: never }
  | { evaluate?: never; evaluateCall: (call: Call, context: CallContext) => Value }
)

const builtins = new Map<string, BuiltinFunction>(Object.entries({
  ...geometryFunctions,
  Dist: geometryFunctions.Distance,
  ...transformationFunctions,
  ...conditionFunctions,
  LiesOn: conditionFunctions.IsOn,
  LieOnOppositeSidesOf: conditionFunctions.IsSeparated,
  ...trigonometryFunctions,
  Trace: {
    arities: [1], argumentError: errors.traceArguments,
    evaluateCall(call, context) {
      const argument = call.arguments[0]
      const object = context.evaluate(argument)
      if (object.kind !== 'point' && object.kind !== 'curve' && object.kind !== 'region' &&
        object.kind !== 'polygon' && object.kind !== 'angle') throw errors.traceArguments()
      return { kind: 'trace', object, ...(argument.kind === 'variable' ? { sourceName: argument.name } : {}) }
    },
  },
  Restrict: {
    arities: [2], argumentError: errors.restrictArguments,
    evaluateCall() { throw errors.restrictTopLevel() },
  },
  Slider: {
    arities: [2, 3], argumentError: errors.sliderArguments,
    evaluateCall(call, context) {
      const args = call.arguments.map(argument => context.evaluate(argument))
      if (args.some(value => !numberValue(value))) throw errors.sliderArguments()
      const range = sliderRange(numeric(args[0]), numeric(args[1]), args[2] ? numeric(args[2]) : undefined)
      return { kind: 'number', value: context.resolveSlider?.(range) ?? sliderValue(range) }
    },
  },
  sqrt: {
    arities: [1], argumentError: errors.squareRootArguments,
    evaluate: ([value]) => ({ kind: 'number', value: squareRoot(numeric(value)) }),
  },
  abs: {
    arities: [1], argumentError: () => errors.conditionArguments('abs', 'one numeric argument'),
    evaluate: ([value]) => ({ kind: 'number', value: Math.abs(numeric(value)) }),
  },
  Point: {
    arities: [0, 1], argumentError: errors.pointArguments,
    evaluateCall(call, context) {
      let curve: Extract<Value, { kind: 'curve' }> | undefined
      if (call.arguments.length) {
        const argument = context.evaluate(call.arguments[0])
        if (argument.kind !== 'curve') throw errors.pointArguments()
        curve = argument
      }
      const point = context.resolvePoint ? context.resolvePoint(curve) :
        curve ? closestPoint(curve.equation, { x: 0, y: 0 }) : { x: 0, y: 0 }
      if (!point) throw errors.emptyPointCurve()
      return { kind: 'point', point }
    },
  },
  Graph: {
    arities: [1], argumentError: errors.graphArguments,
    evaluateCall(call, context) {
      if (call.arguments[0].kind !== 'string') throw errors.graphArguments()
      if (call.graphError) throw createError(call.graphError.message, call.graphError.kind)
      const equation = graphEquation(call.graphExpression ?? call.arguments[0].value,
        name => numeric(context.lookup(name)), expression => numeric(context.evaluate(expression)))
      return curveValue({ equation, parameterization: parameterizeEquation(equation) })
    },
  },
} satisfies Record<string, BuiltinFunction>))

export const functionNames = [...builtins.keys()].sort((a, b) => a.localeCompare(b))
export const canonicalFunctionNames = functionNames.filter(name => canonicalBuiltinFunction(name) === name)

export const reservedNames = new Set(['x', 'y', 'xy', 'self', ...canonicalFunctionNames])

export function isReservedBuiltinName(name: string): boolean {
  return reservedNames.has(name) || builtinFunctionName(name) !== undefined
}

export function isReservedName(name: string): boolean {
  return reservedNames.has(name) || Object.hasOwn(languagePreferences.aliases, name)
}

export function callBuiltin(call: Call, context: CallContext): Value {
  if (Object.hasOwn(builtinFunctionAliases, call.name) && !functionAlias(call.name, languagePreferences.aliases)) {
    throw errors.unknownFunction(call.name)
  }
  const builtin = builtins.get(call.name)
  if (!builtin) throw errors.unknownFunction(call.name)
  if (builtin.arities ? !builtin.arities.includes(call.arguments.length) :
    call.arguments.length < builtin.minArguments) throw builtin.argumentError()
  const args: Value[] = []
  const evaluatedContext: CallContext = { ...context, evaluate(expression, bindings) {
    const value = context.evaluate(expression, bindings)
    const index = call.arguments.indexOf(expression)
    if (index >= 0) args[index] = value
    return value
  } }
  const value = builtin.evaluateCall ? builtin.evaluateCall(call, evaluatedContext) :
    builtin.evaluate(call.arguments.map(argument => evaluatedContext.evaluate(argument)), evaluatedContext)
  return context.constructions?.call(call.name, args, value, context.key ?? 'expression', call) ?? value
}

export function numeric(value: Value): number {
  const number = numberValue(value)
  if (!number) throw errors.numericValueRequired(value.kind)
  return number.value
}
