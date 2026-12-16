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
import { c } from '../geometry/complex'
import { homogeneous, lift, projectivePoint } from '../geometry/projective'
import { complexNumber, cpPointValue, isComplexDomain, promote, realScalar, scalar } from './projective-values'
import { projectiveBuiltin } from './projective-builtins'
import { projectiveGraph } from './projective-graph'
import { circularPoints, projectiveDistance } from '../geometry/projective'
import { projectiveIntersections } from '../geometry/projective-intersections'
import { cpCurve } from './projective-values'
import { projectivePointOnCurve } from '../geometry/projective-projection'
import { pointPairArgument } from './distance-shorthand'

export type PointResolver = (curve?: Extract<Value, { kind: 'curve' }>, initial?: Point) => Point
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
  centerIndex?: number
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
  Complex: {
    arities: [2], argumentError: () => new Error('Expected Complex(real, imaginary).'),
    evaluate: ([re,im]) => complexNumber(c(realScalar(re),realScalar(im))),
  },
  CP: {
    arities: [0,1,2,3], argumentError: () => new Error('Expected CP(), CP(x,y), CP(X,Y,Z), or CP(object).'),
    evaluateCall(call,context) {
      const args = call.arguments.map(argument => context.evaluate(argument))
      if (args.length === 1) return promote(args[0])
      const initial = args.length ? projectivePoint(homogeneous(scalar(args[0]),scalar(args[1]),args[2] ? scalar(args[2]) : c(1))) : projectivePoint(homogeneous(0,0))
      return cpPointValue(lift(context.resolvePoint?.(undefined,initial) ?? initial))
    },
  },
  DistanceSquared: {
    arities: [2], argumentError: errors.distanceArguments,
    evaluate(args,context) {
      if (args.some(isComplexDomain)) {
        const projected=projectiveBuiltin('DistanceSquared',args,context)
        if(projected)return projected
        const result=geometryFunctions.Distance.evaluate!(args,context)
        if(result.kind!=='number')throw errors.distanceArguments()
        return complexNumber(c(result.value*result.value))
      }
      if(args[0].kind==='point'&&args[1].kind==='point') {
        const x=args[0].point.x-args[1].point.x,y=args[0].point.y-args[1].point.y
        return {kind:'number',value:x*x+y*y}
      }
      const result = geometryFunctions.Distance.evaluate!(args,context)
      if (result.kind !== 'number') throw errors.distanceArguments()
      return { kind:'number',value:result.value * result.value }
    },
  },
  ResidualIntersectList: {
    arities: [2], argumentError: errors.intersectionArguments,
    evaluate([first,second],context) {
      if (first.kind !== 'curve' || second.kind !== 'curve') throw errors.intersectionArguments()
      const a = promote(first) as typeof first, b = promote(second) as typeof second
      const result = context.constructions?.intersections(a,b) ?? (() => {
        const points=projectiveIntersections(cpCurve(a),cpCurve(b))
        return points && {items:points.map(cpPointValue),trivialCount:0}
      })()
      if (!result) throw errors.infiniteIntersections()
      const items = [...result.items]
      for(const p of circularPoints) {
        const index=items.findIndex(v=>projectiveDistance(lift(v.point),p)<1e-7)
        if(index>=0) items.splice(index,1)
      }
      return { kind:'list',items }
    },
  },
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
      const value:Value={ kind: 'number', value: context.resolveSlider?.(range) ?? sliderValue(range) }
      return args.some(isComplexDomain)?promote(value):value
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
      const point = context.resolvePoint ? context.resolvePoint(curve) : curve?.projective?projectivePointOnCurve(curve,{x:0,y:0}):
        curve ? closestPoint(curve.equation, { x: 0, y: 0 }) : { x: 0, y: 0 }
      if (!point) throw errors.emptyPointCurve()
      return curve?.projective?cpPointValue(lift(point)):{ kind: 'point', point }
    },
  },
  Graph: {
    arities: [1], argumentError: errors.graphArguments,
    evaluateCall(call, context) {
      if (call.arguments[0].kind !== 'string') throw errors.graphArguments()
      if (call.graphError) throw createError(call.graphError.message, call.graphError.kind)
      const source=call.graphExpression ?? call.arguments[0].value
      let promoted=false
      const real=(value:Value) => {promoted ||= isComplexDomain(value);return numeric(value)}
      try {
        const equation=graphEquation(source,name=>real(context.lookup(name)),expression=>real(context.evaluate(expression)))
        const value=curveValue({equation,parameterization:parameterizeEquation(equation)})
        return promoted?promote(value):value
      } catch(error) {
        try {const result=projectiveGraph(source,context);if(result.promoted)return result.value} catch { /* Preserve ordinary equation errors. */ }
        throw error
      }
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
    let value = context.evaluate(expression, bindings)
    const index = call.arguments.indexOf(expression)
    if (index >= 0) {
      value = pointPairArgument(value, call.name, index, call.arguments.length)
      args[index] = value
    }
    return value
  } }
  let value: Value
  if (builtin.evaluateCall) value = builtin.evaluateCall(call,evaluatedContext)
  else {
    const arguments_ = call.arguments.map(argument => evaluatedContext.evaluate(argument))
    if (arguments_.some(isComplexDomain) && !['Complex','DistanceSquared','ResidualIntersectList'].includes(call.name)) {
      const projected = projectiveBuiltin(call.name,arguments_,evaluatedContext,builtin.centerIndex)
      value = projected ?? promote(builtin.evaluate(arguments_,evaluatedContext))
    } else value = builtin.evaluate(arguments_,evaluatedContext)
  }
  return context.constructions?.call(call.name, args, value, context.key ?? 'expression', call) ?? value
}

export function numeric(value: Value): number {
  const number = numberValue(value)
  if (!number) throw errors.numericValueRequired(value.kind)
  if (number.complex?.im) throw new Error('A real number is required.')
  return number.value
}
