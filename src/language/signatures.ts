/* Accepted function overloads for editor hints; validation stays with the built-ins. */
import { trigonometryFunctions } from './builtins/trigonometry'
import { canonicalFunction, languagePreferences } from './preferences'
import { builtinFunctionAliases, canonicalBuiltinFunction } from './function-aliases'
import { tokenize } from './tokens'
import { commentStart } from './comments'
import { triangleCenterInputHint } from './triangle-center-help'

type Overloads = readonly (readonly string[])[]
const point = 'Point', line = 'Line | Ray | Segment'
const apolloniusObject = 'Point | Line | Circle'
const objects = ['Point', 'Curve', 'Region', 'Polygon', 'Angle']
const triangle: Overloads = [[point, point, point], ['Region'], ['Polygon']]
const excentral: Overloads = [[point, point, point], ['Region', point], ['Polygon', point]]
const signatures: Record<string, Overloads> = {
  Point: [[], ['Curve']],
  Graph: [['String']],
  Slider: [['Number', 'Number'], ['Number', 'Number', 'Number']],
  Restrict: [[point, 'Condition'], [point, 'String']],
  Trace: objects.map(type => [type]),
  sqrt: [['Number']],
  abs: [['Number']],
  IsCoincident: [[point, point]],
  IsSeparated: [[point, point, 'Curve']],
  IsIntersecting: [['Segment', 'Segment']],
  Line: [[point, point], [point, line]],
  Segment: [[point, point]],
  Ray: [[point, point]],
  Midpoint: [[point, point], ['Arc']],
  Center: [[point, point], ['Segment'], ['Conic'], ['Region'], ['Polygon']],
  PerpendicularBisector: [[point, point], ['Segment']],
  AngleBisector: [[point, point, point]],
  ExternalAngleBisector: [[point, point, point]],
  PerpendicularLine: [[point, line]],
  ParallelLine: [[point, line]],
  Foot: [[point, line]],
  Circle: [[point, point], [point, 'Number'], [point, point, point]],
  Arc: [[point, point, point]],
  ComplementArc: [[point, point, point]],
  MinorArc: [[point, point, point]],
  MajorArc: [[point, point, point]],
  ArcMidpoint: [[point, point, point], ['Arc']],
  ComplementArcMidpoint: [[point, point, point], ['Arc']],
  MinorArcMidpoint: [[point, point, point], ['Arc']],
  MajorArcMidpoint: [[point, point, point], ['Arc']],
  Ellipse: [[point, point, point]],
  Hyperbola: [[point, point, point]],
  Parabola: [[point, line]],
  Conic: [[point, point, point, point, point]],
  FocusList: [['Conic']],
  Focus: [['Conic'], ['Conic', 'Integer']],
  Radius: [['Circle']],
  Incircle: triangle,
  Excircle: excentral,
  Inradius: triangle,
  Circumradius: triangle,
  Exsimilicenter: [['Circle', 'Circle']],
  Insimilicenter: [['Circle', 'Circle']],
  RadicalAxis: [['Circle | Point', 'Circle | Point']],
  RadicalCenter: [['Circle | Point', 'Circle | Point', 'Circle | Point']],
  TriangleCenter: triangle.map(types => [...types, 'Integer']),
  IdentifyCenter: triangle.map(types => [point, ...types]),
  Incenter: triangle,
  Excenter: excentral,
  Centroid: triangle,
  Circumcenter: triangle,
  Orthocenter: triangle,
  NinePointCenter: triangle,
  SymmedianPoint: triangle,
  GergonnePoint: triangle,
  NagelPoint: triangle,
  Mittenpunkt: triangle,
  SpiekerCenter: triangle,
  FeuerbachPoint: triangle,
  FirstIsogonicCenter: triangle,
  SecondIsogonicCenter: triangle,
  FirstIsodynamicPoint: triangle,
  SecondIsodynamicPoint: triangle,
  FirstNapoleonPoint: triangle,
  SecondNapoleonPoint: triangle,
  ClawsonPoint: triangle,
  DeLongchampsPoint: triangle,
  SchifflerPoint: triangle,
  ExeterPoint: triangle,
  BrocardMidpoint: triangle,
  BevanPoint: triangle,
  KosnitaPoint: triangle,
  PrasolovPoint: triangle,
  ThirdBrocardPoint: triangle,
  TarryPoint: triangle,
  SteinerPoint: triangle,
  ParryPoint: triangle,
  KiepertHyperbolaCenter: triangle,
  JerabekHyperbolaCenter: triangle,
  IsoperimetricPoint: triangle,
  EqualDetourPoint: triangle,
  ApolloniusPoint: triangle,
  BrocardCircleCenter: triangle,
  SchouteCenter: triangle,
  FermatPoint: triangle,
  Angle: [[point, point, point], [line, line]],
  DirectedAngle: [[point, point, point], [line, line]],
  Distance: [[point, point], [point, 'Curve'], [point, 'Region'], [point, 'Polygon'], ['Line', 'Line']],
  ApolloniusList: [[apolloniusObject, apolloniusObject, apolloniusObject]],
  Apollonius: [[apolloniusObject, apolloniusObject, apolloniusObject], [apolloniusObject, apolloniusObject, apolloniusObject, 'Integer']],
  IntersectList: [['Curve', 'Curve']],
  Intersect: [['Curve', 'Curve'], ['Curve', 'Curve', 'Integer'], ['Curve', 'Curve', 'Integer', 'Condition']],
  TangentList: [[point, 'Curve'], ['Conic', 'Conic']],
  Tangent: [[point, 'Curve'], [point, 'Curve', 'Integer'], ['Conic', 'Conic'], ['Conic', 'Conic', 'Integer']],
  ExternalTangentList: [['Circle', 'Circle']],
  InternalTangentList: [['Circle', 'Circle']],
  ExternalTangent: [['Circle', 'Circle'], ['Circle', 'Circle', 'Integer']],
  InternalTangent: [['Circle', 'Circle'], ['Circle', 'Circle', 'Integer']],
  Polar: [[point, 'Conic'], [line, 'Conic']],
  Polygon: [[point, point, point, 'Point…']],
  RegularPolygon: [[point, point, 'Integer', 'Integer'], [point, point, 'Integer']],
  RegularPolygonByCenter: [[point, point, 'Integer', 'Integer'], [point, point, 'Integer']],
  CrossRatio: [[point, point, point, point]],
  AffineRatio: [[point, point, point]],
  HarmonicConjugate: [[point, point, point]],
  RatioPoint: [[point, point, 'Number']],
  Dot: [[point, point]],
  Cross: [[point, point]],
  UnitVector: [[point], [line]],
  PerpendicularVector: [[point], [line]],
  Length: [[point], ['Segment'], ['Circle']],
  Perimeter: [['Polygon'], ['Region']],
  Semiperimeter: [['Polygon'], ['Region']],
  SignedArea: [['Polygon'], ['Region']],
  Vertex: [['Polygon', 'Integer'], ['Region', 'Integer']],
  Side: [['Polygon', 'Integer'], ['Region', 'Integer']],
  InteriorAngles: [['Polygon'], ['Region']],
  IsPerpendicular: [[line, line]],
  Diameter: [['Circle']],
  ArcLength: [['Curve']],
  SectorArea: [['Curve']],
  Slope: [[line]],
  ClosestPoint: [[point, 'Curve']],
  Region: [[point, point, point, 'Point…']],
  Area: [['Region'], ['Polygon'], ['List<Point>'], [point, point, point, 'Point…']],
  IsConvex: [['Region'], ['Polygon'], ['List<Point>'], [point, point, point, 'Point…']],
  IsogonalConjugate: [[point, 'Region'], [point, 'Polygon'], [point, point, point, point, 'Point…']],
  IsContained: [[point, 'Region'], [point, 'Polygon'], [point, 'Curve']],
  IsCollinear: [[point, point, point]],
  IsCyclic: [[point, point, point, point]],
  IsDistinct: [[point, point, 'Point…'], [point, point, 'Point…', 'Number']],
  IsOn: [[point, 'Curve'], [point, 'Polygon'], [point, 'Region']],
  IsConcurrent: [[line, line, line]],
  IsParallel: [[line, line]],
  IsTangent: [['Curve', 'Curve']],
  Reflect: [...objects.flatMap(type => [[type, point], [type, line]]), ...['Point', 'Line', 'Circle'].map(type => [type, 'Circle'])],
  Invert: ['Point', 'Line', 'Circle'].flatMap(type => [[type, 'Circle'], [type, point, 'Number']]),
  NegativeInvert: ['Point', 'Line', 'Circle'].map(type => [type, point, 'Number']),
  InversionImage: [['Object', point, 'Number']],
  Rotate: objects.map(type => [type, 'Number', point]),
  Translate: objects.map(type => [type, point]),
  ...Object.fromEntries(Object.keys(trigonometryFunctions).map(name => [name, [['Number']]])),
}

export function functionOverloads(name: string): Overloads {
  if (Object.hasOwn(builtinFunctionAliases, name) && !Object.hasOwn(languagePreferences.aliases, name)) return []
  const canonical = canonicalBuiltinFunction(canonicalFunction(name))
  return Object.hasOwn(signatures, canonical) ? signatures[canonical] : []
}

export function functionSignatures(name: string): string[] {
  return functionOverloads(name).map(types => `${name}(${types.map(type => type.endsWith('…') ? `[<${type.slice(0, -1)}>, …]` : `<${type}>`).join(', ')})`)
}

export interface SignatureHelp { name: string; signatures: string[]; atName: boolean; tip?: string }
export function functionSignatureHelp(source: string, start: number, end = start): SignatureHelp | undefined {
  if (start !== end) return
  // Source rows are independent, including rows with unfinished parentheses.
  const rowStart = source.lastIndexOf('\n', start - 1) + 1
  const before = source.slice(rowStart, start)
  if (commentStart(before) < before.length) return
  let tokens
  try { tokens = tokenize(before).slice(0, -1) } catch { return }
  const last = tokens.at(-1)
  if (last?.kind === 'name' && last.column - 1 + last.text.length === before.length &&
    !/[A-Za-z_0-9'{}]/.test(source[start] ?? '') &&
    !/[.'{}^]/.test(before[last.column - 2] ?? '') && !/^\s*=(?!=)/.test(source.slice(start))) {
    const overloads = functionSignatures(last.text)
    if (overloads.length) return { name: last.text, signatures: overloads, atName: true }
  }
  const stack: { closer: string; name?: string }[] = []
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.kind !== 'symbol') continue
    if (token.text === '(' || token.text === '[') {
      const previous = tokens[index - 1]
      stack.push({ closer: token.text === '(' ? ')' : ']',
        name: token.text === '(' && previous?.kind === 'name' && functionSignatures(previous.text).length ? previous.text : undefined })
    } else if (token.text === ')' || token.text === ']') {
      if (stack.pop()?.closer !== token.text) return
    }
  }
  const name = stack.findLast(frame => frame.name)?.name
  const tip = triangleCenterInputHint(before)
  return name || tip ? { name: name ?? 'TriangleCenter', signatures: name ? functionSignatures(name) : [], atName: false, ...(tip ? { tip } : {}) } : undefined
}
