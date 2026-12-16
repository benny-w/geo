/* Translate validated construction calls into Asymptote math. */
import { parameterAt } from '../../geometry/parameterization'
import { triangleCenterFunctions } from '../../language/builtins/triangle-centers'
import { canonicalBuiltinFunction, functionAlias } from '../../language/function-aliases'
import { languagePreferences } from '../../language/preferences'
import type { Value } from '../../language/types'
import { numberValue } from '../../language/values'
import { array, call, coordinate, numeric, real, type SymbolicValue } from './symbolic-values'

type PointValue = Extract<Value, { kind: 'point' }>
type CurveValue = Extract<Value, { kind: 'curve' }>
const arcKinds = ['Arc', 'ComplementArc', 'MinorArc', 'MajorArc']

export function symbolicCall(rawName: string, args: readonly SymbolicValue[], value: Value, require: (name: string) => string): string | undefined {
  const name = functionAlias(rawName, languagePreferences.aliases) ?? canonicalBuiltinFunction(rawName)
  const [a, b, c, d] = args.map(arg => arg.expression), count = args.length
  const n = (i: number) => numeric(args[i], require)
  const index = (i: number, fallback = '0') => args[i] ? `((int)(${n(i)})-1)` : fallback
  const kind = (i: number) => args[i]?.value.kind
  const h = (helper: string, ...parameters: string[]) => call(require(helper), ...parameters)
  const vector = (i: number) => kind(i) === 'curve' ? `(${args[i].expression}).direction` : args[i].expression
  const origin = (line: string) => `(${line}).origin`
  const direction = (line: string) => `(${line}).direction`
  const circle = (i: number) => kind(i) === 'point' ? h('geoCircle', args[i].expression, '0') : args[i].expression
  const sub = (a: string, b: string) => `(${a}-${b})`
  const line = (a: string, b: string, bound?: string) => h('geoLine', a, sub(b, a), ...(bound ? [bound] : []))
  const middle = (a: string, b: string) => `((${a}+${b})/2)`
  const values = args.map(arg => arg.expression)
  const vertices = (args: readonly SymbolicValue[]) => args.length === 1 ? args[0].expression :
    array('pair', args.map(arg => arg.expression))
  const triangle = (args: readonly SymbolicValue[]) => args.length === 1 ?
    [0, 1, 2].map(i => `(${args[0].expression})[${i}]`) : args.map(arg => arg.expression)
  const selectedTriangle = () => {
    if (count !== 2) return triangle(args)
    const triangleValue = args[0].value
    const points = triangleValue.kind === 'polygon' ? triangleValue.region.points : triangleValue.kind === 'region' ? triangleValue.points : []
    const vertex = (args[1].value as PointValue).point
    const i = points.findIndex(p => p.x === vertex.x && p.y === vertex.y)
    return [b, `(${a})[${(i+1)%3}]`, `(${a})[${(i+2)%3}]`]
  }
  const mapSelected = (type: 'pair' | 'GeoCurve', select: (value: Value) => string): string =>
    value.kind === 'list' ? array(type === 'pair' ? type : require(type), value.items.map(select)) : select(value)
  const intersection = (a: string, b: string) => h('geoIntersections', a, b)
  const midpoint = () => count === 2 ? middle(a, b) : h('geoArcMidpoint', a)
  const diff = () => sub(a,b)
  const cross = (u: string, v: string) => h('geoCross', u, v)
  const length = (a: string) => call('length', a)
  const center = (curve: string) => h('geoCenter', curve)
  const radius = (curve: string) => h('geoRadius', curve)
  const transform = (t: string) => {
    switch (kind(0)) {
      case 'point': return `(${t}*${a})`
      case 'curve': return h('geoTransform', t, a)
      case 'angle': return h('geoTransformAngle', t, a)
      case 'polygon':
      case 'region': return h('geoTransformRegion', t, a)
    }
  }
  function invert(center: string, radius: string) {
    const power = `${name === 'NegativeInvert' ? '-' : ''}(${radius})^2`
    if (kind(0) === 'point') return h('geoInvertPoint', a, center, power)
    if (kind(0) === 'curve') return h('geoInvertCurve', a, center, power)
  }
  switch (name) {
    case 'Point': return kind(0) === 'curve' ? h('geoClosest', '(0,0)', a) : '(0,0)'
    case 'CP':
      if (count === 1) return a
      if (count === 0) return '(0,0)'
      if (args.every(arg => { const number = numberValue(arg.value); return number && !number.complex?.im })) {
        return count === 2 ? `(${n(0)}, ${n(1)})` : `((${n(0)}, ${n(1)})/${n(2)})`
      }
      return
    case 'Complex':
      return value.kind === 'number' && !value.complex?.im ? n(0) : `(${n(0)}, ${n(1)})`
    case 'Trace': return a
    case 'Line': return kind(1) === 'curve' ? h('geoLine', a, direction(b)) : line(a,b)
    case 'Segment': return line(a,b,'1')
    case 'Ray': return line(a,b,'2')
    case 'ParallelLine': return h('geoLine', a, direction(b))
    case 'PerpendicularLine': return h('geoLine', a, `(0,1)*${direction(b)}`)
    case 'PerpendicularBisector': return count === 1 ?
      h('geoLine', `(${origin(a)}+${direction(a)}/2)`, `(0,1)*${direction(a)}`) :
      h('geoLine', middle(a, b), `(0,1)*${sub(b,a)}`)
    case 'AngleBisector':
    case 'ExternalAngleBisector': return h('geoBisector', ...values, name === 'ExternalAngleBisector' ? 'true' : 'false')
    case 'Foot': return count === 3 ? `projection(${b}, ${c})*${a}` :
      `projection(${origin(b)}, ${origin(b)}+${direction(b)})*${a}`
    case 'ClosestPoint': return h('geoClosest', a, b)
    case 'Midpoint': return midpoint()
    case 'Center':
      if (count === 2) return midpoint()
      if (kind(0) === 'region' || kind(0) === 'polygon') return h('geoRegionCenter', a)
      if (kind(0) === 'curve' && (args[0].value as CurveValue).equation.kind === 'line') return `(${origin(a)}+${direction(a)}/2)`
      return center(a)
    case 'Circumcircle':
    case 'Circle':
      if (count === 3) return h('geoCircleThrough', a, b, c)
      return h('geoCircle', a, kind(1) === 'point' ? length(diff()) : n(1))
    case 'Arc':
    case 'ComplementArc':
    case 'MinorArc':
    case 'MajorArc': return h('geoArc', a, b, c, String(arcKinds.indexOf(name)))
    case 'ArcMidpoint':
    case 'ComplementArcMidpoint':
    case 'MinorArcMidpoint':
    case 'MajorArcMidpoint': return h('geoArcMidpoint', count === 1 ? a : h('geoArc', a,b,c,'0'), String(arcKinds.indexOf(name.slice(0, -8))))
    case 'Radius': return radius(a)
    case 'Diameter': return `(2*${radius(a)})`
    case 'ArcLength': return h('geoArcLength', a)
    case 'SectorArea': return `(abs((${a}).arcSweep)*${radius(a)}^2/2)`
    case 'Ellipse':
    case 'Hyperbola': return h('geoFocalConic', a, b, c, name === 'Hyperbola' ? 'true' : 'false')
    case 'Parabola': return h('geoParabola', a, b)
    case 'Conic': return h('geoConic', ...values)
    case 'Focus': return `${h('geoFoci',a)}[${index(1)}]`
    case 'FocusList': return h('geoFoci', a)
    case 'Incircle': return h('geoCircle', h('geoIncenter', ...triangle(args)), h('geoInradius', ...triangle(args)))
    case 'Excenter': return h('geoIncenter', ...selectedTriangle(), 'true')
    case 'Excircle': return h('geoCircle', h('geoIncenter', ...selectedTriangle(), 'true'), h('geoExradius', ...selectedTriangle()))
    case 'Circumradius': return h('geoCircumradius', ...triangle(args))
    case 'Inradius': return h('geoInradius', ...triangle(args))
    case 'BrocardPoint': {
      const indexed = count === 2 || count === 4
      return h('geoBrocard', ...triangle(indexed ? args.slice(0, -1) : args), indexed ? `(int)(${n(count-1)})` : '1')
    }
    case 'FermatPoint': return h('geoFermat', ...triangle(args))
    case 'Incenter': return h('geoIncenter', ...triangle(args))
    case 'Circumcenter': return h('geoCircumcenter', ...triangle(args))
    case 'Centroid': return h('geoCentroid', ...triangle(args))
    case 'TriangleCenter': return h('geoTriangleCenter', ...triangle(args.slice(0,-1)), `(int)(${n(count-1)})`)
    case 'Exsimilicenter':
    case 'Insimilicenter': return h('geoSimilitude', a, b, name === 'Insimilicenter' ? 'true' : 'false')
    case 'RadicalAxis': return h('geoRadicalAxis', circle(0), circle(1))
    case 'RadicalCenter': return `${intersection(h('geoRadicalAxis',circle(0),circle(1)), h('geoRadicalAxis',circle(0),circle(2)))}[0]`
    case 'Intersect':
    case 'ResidualIntersectList':
    case 'IntersectList': {
      const candidates = intersection(a,b)
      const frame = (args[0].value as CurveValue).parameterization
      return mapSelected('pair', item => {
        const point = (item as PointValue).point
        if (frame.kind === 'empty') return h('geoSelectPoint', candidates, coordinate(point))
        const t = parameterAt(frame,point)
        const seed = h('geoPointAt',a,real(t.value),...('branch' in t ? [real(t.branch)] : []))
        return h('geoSelectPoint', candidates, seed)
      })
    }
    case 'Apollonius':
    case 'ApolloniusList': {
      const candidates = h('geoApollonius', circle(0), circle(1), circle(2))
      return mapSelected('GeoCurve', item => {
        const frame = (item as CurveValue).parameterization
        return frame.kind === 'conic' ? h('geoSelectCircle', candidates, coordinate(frame.focus), real(frame.l)) : ''
      })
    }
    case 'ExternalTangent':
    case 'ExternalTangentList':
    case 'InternalTangent':
    case 'InternalTangentList':
    case 'Tangent':
    case 'TangentList': {
      const candidates = kind(0) === 'point' ? h('geoTangentLines',a,b) :
        h('geoCommonTangents', a, b, name.startsWith('External') ? '1' : name.startsWith('Internal') ? '2' : '0')
      return mapSelected('GeoCurve', item => {
        const frame = (item as CurveValue).parameterization
        return frame.kind === 'line' ? h('geoSelectLine', candidates, coordinate(frame.origin), coordinate(frame.direction)) : ''
      })
    }
    case 'Polar': return h(kind(0) === 'point' ? 'geoPolar' : 'geoPole', a, b)
    case 'Polygon':
    case 'Triangle':
    case 'Region': return array('pair', values)
    case 'RegularPolygon':
    case 'RegularPolygonByCenter': return h('geoRegularPolygon', a, b, `(int)(${n(2)})`, d ? n(3) : '1', name === 'RegularPolygonByCenter' ? 'true' : 'false')
    case 'Vertex': return `(${a})[${index(1)}]`
    case 'Side': return h('geoSide', a, index(1))
    case 'Area': return call('abs', h('geoSignedArea', vertices(args)))
    case 'SignedArea': return h('geoSignedArea', a)
    case 'Perimeter': return h('geoPerimeter', a)
    case 'Semiperimeter': return `(${h('geoPerimeter', a)}/2)`
    case 'InteriorAngles': return h('geoInteriorAngles', a)
    case 'IsogonalConjugate': return h('geoIsogonal', a, vertices(args.slice(1)))
    case 'RatioPoint': return `(${a}+${n(2)}*${sub(b,a)})`
    case 'AffineRatio': return h('geoAffineRatio', a, b, c)
    case 'CrossRatio': return h('geoCrossRatio', a, b, c, d)
    case 'HarmonicConjugate': return h('geoHarmonic', a, b, c)
    case 'Dot': return call('dot', a, b)
    case 'Cross': return cross(a,b)
    case 'UnitVector': return call('unit', vector(0))
    case 'PerpendicularVector': return `((0,1)*${vector(0)})`
    case 'Slope': return `(${direction(a)}.y/${direction(a)}.x)`
    case 'Length': {
      if (kind(0) === 'point') return length(a)
      const equation = (args[0].value as CurveValue).equation
      if (equation.kind === 'line') return length(direction(a))
      return equation.arc ? h('geoArcLength', a) : `(twopi*${radius(a)})`
    }
    case 'Distance':
    case 'DistanceSquared': {
      const distance = kind(0) === 'curve' ? h('geoLineDistance', a, b) :
        kind(1) === 'point' ? length(diff()) :
        kind(1) === 'curve' ? length(sub(a,h('geoClosest',a,b))) : h('geoDistanceToBoundary',a,b)
      return name === 'Distance' ? distance : `${distance}^2`
    }
    case 'Rotate': return transform(call('rotate', n(1), c))
    case 'Translate': return transform(call('shift', b))
    case 'Reflect':
      if (kind(1) === 'point') return transform(call('rotate', '180', b))
      if ((args[1].value as CurveValue).equation.kind === 'conic') return invert(center(b), radius(b))
      return transform(call('reflect', origin(b), `(${origin(b)}+${direction(b)})`))
    case 'Invert':
    case 'NegativeInvert':
    case 'InversionImage': return count === 2 ? invert(center(b), radius(b)) : invert(b,n(2))
    case 'Angle':
    case 'DirectedAngle': return count === 3 ? h('geoAngle', b, diff(), sub(c,b), name === 'DirectedAngle' ? 'true' : 'false') :
      h('geoLineAngle', a, b, name === 'DirectedAngle' ? 'true' : 'false')
    case 'IsCoincident': return `(${a} == ${b})`
    case 'IsCollinear': return `(abs(${cross(sub(b,a),sub(c,a))}) <= 1e-9)`
    case 'IsCyclic': return `(abs(length(${d}-${h('geoCircumcenter',a,b,c)})-${h('geoCircumradius',a,b,c)}) <= 1e-9)`
    case 'IsPerpendicular': return `(abs(dot(unit(${direction(a)}), unit(${direction(b)}))) <= 1e-9)`
    case 'IsParallel': return `(abs(${cross(call('unit',direction(a)),call('unit',direction(b)))}) <= 1e-9)`
    case 'IsIntersecting': return `(${intersection(a,b)}.length > 0)`
    case 'IsConcurrent': return h('geoConcurrent', a,b,c)
    case 'IsDistinct': {
      const last = args[count-1].value
      const hasSensitivity = (last.kind === 'number' || last.kind === 'curve') && numberValue(last)
      return h('geoDistinct', vertices(hasSensitivity ? args.slice(0,-1) : args), hasSensitivity ? n(count-1) : '0')
    }
    case 'IsConvex': return h('geoConvex', vertices(args))
    case 'IsSeparated': return `(${h('geoEval',`(${c}).q`,a)}*${h('geoEval',`(${c}).q`,b)} < 0)`
    case 'IsOn':
    case 'IsContained':
      if (kind(1) === 'curve') return name === 'IsOn' ? `(length(${a}-${h('geoClosest',a,b)}) <= 1e-9)` : `(${h('geoEval',`(${b}).q`,a)} <= 1e-9)`
      if (name === 'IsOn' && kind(1) === 'polygon') return `(${h('geoDistanceToBoundary',a,b)} <= 1e-9)`
      return h('geoContainsRegion', a,b)
    case 'IsTangent': return h('geoIsTangent', a,b)
    case 'abs': return call('abs', n(0))
    case 'sqrt':
      return value.kind === 'number' && value.complex?.im && kind(0) === 'number' &&
        !(args[0].value as Extract<Value, {kind:'number'}>).complex?.im ? call('sqrt', `(${n(0)}, 0)`) : call('sqrt', n(0))
  }
  const centerIndex = triangleCenterFunctions[name]?.centerIndex
  if (centerIndex !== undefined) return h('geoTriangleCenter', ...triangle(args), String(centerIndex))
  const trig = trigonometry[name]
  return trig && trig(n(0))
}

const trigonometry: Record<string, (n: string) => string> = {
  Sin: n => `sin(${n}*pi/180)`, Cos: n => `cos(${n}*pi/180)`, Tan: n => `tan(${n}*pi/180)`,
  Sec: n => `(1/cos(${n}*pi/180))`, Csc: n => `(1/sin(${n}*pi/180))`, Cot: n => `(1/tan(${n}*pi/180))`,
  Arcsin: n => `(asin(${n})*180/pi)`, Arccos: n => `(acos(${n})*180/pi)`, Arctan: n => `(atan(${n})*180/pi)`,
  Arcsec: n => `(acos(1/${n})*180/pi)`, Arccsc: n => `(asin(1/${n})*180/pi)`, Arccot: n => `(atan2(1,${n})*180/pi)`,
  Sinh: n => call('sinh',n), Cosh: n => call('cosh',n), Tanh: n => call('tanh',n),
  Sech: n => `(1/cosh(${n}))`, Csch: n => `(1/sinh(${n}))`, Coth: n => `(1/tanh(${n}))`,
  Arcsinh: n => call('asinh',n), Arccosh: n => call('acosh',n), Arctanh: n => call('atanh',n),
  Arcsech: n => `acosh(1/${n})`, Arccsch: n => `asinh(1/${n})`, Arccoth: n => `atanh(1/${n})`,
}
