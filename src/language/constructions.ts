/* Evaluation-local construction identities and proven point/curve incidence.
 * Aliases and list extraction keep identity by sharing values/equations. Only
 * earlier top-level point definitions qualify as trivial intersections. Tangent
 * contacts share branch history; all tangent results remain nontrivial. */
import { circleWithRadius } from '../geometry/circles'
import { apolloniusCircles } from '../geometry/apollonius'
import { apolloniusObject } from './builtins/apollonius'
import { evaluateLine } from './builtins/lines'
import { intersectionPoints } from '../geometry/intersections'
import { commonTangentLines } from '../geometry/common-tangents'
import { tangentLines } from '../geometry/tangents'
import { invertPoint } from '../geometry/inversion'
import { expressionSource } from './source'
import type { Expression } from './parser'
import { inversionArguments } from './inversion'
import { withinArc } from '../geometry/arcs'
import { curveMagnitude, emptyIntersectionHistory, trackIntersections, type IntersectionHistory, type IntersectionTrack } from '../geometry/intersection-tracking'
import type { Curve, Equation, Inversion, Point, Tangency } from '../geometry/types'
import type { Value } from './types'
import { abs, neg, sqrt, sub, type Complex } from '../geometry/complex'
import { homogeneous, lift, projectiveDistance, projectivePoint, type ComplexPoint } from '../geometry/projective'
import { projectiveIntersections } from '../geometry/projective-intersections'
import { cpCurve, isComplexDomain } from './projective-values'
import { intersectionSelectionTag, type IntersectionChoice } from './intersection-selection'

type PointValue = Extract<Value, { kind: 'point' }>
type CurveValue = Extract<Value, { kind: 'curve' }>
export interface OrderedIntersections { items: readonly PointValue[]; trivialCount: number }
interface PointIdentity { curves: Set<string>; key?: string; intersectionSelection?: readonly [string | Equation, string | Equation] }
interface SelectionOrder {
  keys: Set<string>
  selected: Set<Point>
  track?: IntersectionTrack
}

export class Constructions {
  private curves = new Map<Equation, string>()
  private incidence = new Map<Equation, string>()
  private unboundedLines = new Set<string>()
  private points = new Map<PointValue, PointIdentity>()
  private invertedPoints = new Map<PointValue, Map<string, PointValue>>()
  private invertedCurves: { source: Curve; image: Curve; key: string; inversion: Inversion }[] = []
  private defined: PointValue[] = []
  private definedSet = new Set<PointValue>()
  private solved = new Map<string, readonly PointValue[] | null>()
  private solvedTangents = new Map<string, readonly CurveValue[] | null>()
  private selectionOrders = new Map<string, SelectionOrder>()
  private readonly chooseIntersection?: IntersectionChoice
  private previous: IntersectionHistory
  private activeTracks=new Set<string>()
  private pairs: Map<string, IntersectionTrack>
  readonly history: IntersectionHistory

  projectiveBranches(tag:string,args:readonly Value[],points:readonly ComplexPoint[],limit=4,radii?:readonly Complex[]):ComplexPoint[] {
    const identities=args.map((value,i)=>value.kind==='curve'?this.curves.get(value.equation)??`curve:${i}`:
      value.kind==='point'?this.points.get(value)?.key??`point:${i}`:`argument:${i}`)
    const key=JSON.stringify([`cp-${tag}`,...identities]), frame:Curve={equation:{kind:'line',line:{a:1,b:0,c:0}},parameterization:{kind:'empty'}}
    const inputs=points.map((p,i)=>({...projectivePoint(p),...(radii?.[i]?{complexRadius:radii[i]}:{})}))
    const ordered=trackIntersections(frame,frame,inputs,this.previous.pairs.get(key),limit)
    this.pairs.set(key,ordered.track)
    this.activeTracks.add(key)
    return ordered.points.map(p=>points[inputs.indexOf(p)])
  }

  squareRoot(value: Complex, key: string): Complex {
    const id = JSON.stringify(['root',key,key]), saved = this.previous.pairs.get(id)?.branches[0]?.point
    const previous = saved ? { re:saved.x,im:saved.y } : undefined
    let result = sqrt(value)
    if (previous && abs(sub(neg(result),previous)) < abs(sub(result,previous))) result = neg(result)
    // A point carries a homogeneous normalization, so retain the scalar in its
    // affine coordinate rather than assuming X is unnormalized.
    const point = { x:result.re,y:result.im,cp:homogeneous(result,0) }
    this.pairs.set(id,{ frame:{ origin:{x:0,y:0},axis:{x:1,y:0},scale:1 },branches:[{ point,local:point,visible:true }] })
    this.activeTracks.add(id)
    return result
  }

  constructor(previous = emptyIntersectionHistory(), chooseIntersection?: IntersectionChoice) {
    this.previous = previous
    this.chooseIntersection = chooseIntersection
    this.pairs = new Map(previous.pairs)
    this.history = { pairs: this.pairs }
  }

  // Trial evaluations rebuild point definitions without publishing branch history.
  fork(excluded: ReadonlySet<Value>): Constructions {
    const trial = new Constructions({pairs:new Map([...this.previous.pairs,...[...this.history.pairs].filter(([key])=>key.startsWith('["root",'))])})
    trial.curves = new Map(this.curves)
    trial.incidence = new Map(this.incidence)
    trial.unboundedLines = new Set(this.unboundedLines)
    trial.points = new Map([...this.points]
      .map(([value, identity]) => [value, { ...identity, curves: new Set(identity.curves) }]))
    trial.invertedPoints = new Map([...this.invertedPoints].map(([point, values]) => [point, new Map(values)]))
    trial.invertedCurves = [...this.invertedCurves]
    trial.defined = this.defined.filter(value => !excluded.has(value))
    trial.definedSet = new Set(trial.defined)
    return trial
  }

  acceptRoots(trial:Constructions) {
    for(const key of trial.activeTracks) {
      if(!key.startsWith('["root",'))continue
      const track=trial.history.pairs.get(key)
      if(track){this.pairs.set(key,track);this.activeTracks.add(key)}
    }
  }

  finish() {
    for (const [key, track] of this.pairs) {
      if (this.activeTracks.has(key)||this.solved.get(key) != null || this.solvedTangents.get(key) != null) continue
      this.pairs.set(key, { ...track, branches: track.branches.map(branch => ({ ...branch, visible: false })) })
    }
  }

  private point(value: PointValue, curves: readonly Curve[] = []): PointValue {
    let identity = this.points.get(value)
    if (!identity) { identity = { curves: new Set() }; this.points.set(value, identity) }
    for (const curve of curves) {
      const id = this.incidence.get(curve.equation)
      if (id) identity.curves.add(id)
    }
    return value
  }

  define(value: Value, key: string) {
    if (value.kind !== 'point' || this.definedSet.has(value)) return
    this.point(value)
    this.points.get(value)!.key ??= key
    this.definedSet.add(value)
    this.defined.push(value)
    for (const [inverse, partner] of this.invertedPoints.get(value) ?? []) this.define(partner, `${key}/inverse/${inverse}`)
  }

  private curve(value: Extract<Value, { kind: 'curve' }>, key: string, through: readonly Value[]) {
    // Two distinct points proven to lie on an infinite line determine that line.
    // Share their incidence without changing each call's branch-history identity.
    let incidenceKey = this.incidence.get(value.equation) ?? key
    const unboundedLine = value.equation.kind === 'line' && !value.equation.inequality
    if (unboundedLine && through.length === 2 && through[0].kind === 'point' && through[1].kind === 'point') {
      const first = this.points.get(through[0]), second = this.points.get(through[1])
      incidenceKey = [...first?.curves ?? []].find(id => this.unboundedLines.has(id) && second?.curves.has(id)) ?? key
    }
    this.curves.set(value.equation, key)
    this.incidence.set(value.equation, incidenceKey)
    if (unboundedLine) this.unboundedLines.add(incidenceKey)
    for (const point of through) if (point.kind === 'point') this.point(point, [value])
  }

  isPointOnCurve(point: PointValue, equation: Equation): boolean {
    const id = this.incidence.get(equation)
    return id !== undefined && !!this.points.get(point)?.curves.has(id)
  }

  call(name: string, args: readonly Value[], value: Value, key: string, call?: Extract<Expression, { kind: 'call' }>): Value {
    if (name === 'CP' && args.length === 1) {
      const source = args[0]
      if (source.kind === 'point' && value.kind === 'point') {
        const identity = this.points.get(source)
        if (identity) this.points.set(value,{ ...identity,curves:new Set(identity.curves) })
      }
      if (source.kind === 'curve' && value.kind === 'curve') {
        const identity = this.curves.get(source.equation), incidence = this.incidence.get(source.equation)
        if (identity) this.curves.set(value.equation,identity)
        if (incidence) this.incidence.set(value.equation,incidence)
      }
      return value
    }
    if (name === 'Intersect' && value.kind === 'point' && args[0].kind === 'curve' && args[1].kind === 'curve') {
      // An already defined construction point keeps its original identity and
      // its existing place in the trivial prefix.
      if (this.definedSet.has(value)) return value
      // Keep incidence for other curve pairs without reordering this pair.
      // Copy the value so shared list items and original points keep their identity.
      const selected: PointValue = { ...value }
      const identity = this.points.get(value)
      this.points.set(selected, { curves: new Set(identity?.curves), intersectionSelection: [
        this.incidence.get(args[0].equation) ?? args[0].equation,
        this.incidence.get(args[1].equation) ?? args[1].equation,
      ] })
      return selected
    }
    const inverse = !args.some(isComplexDomain) && (['Invert', 'NegativeInvert', 'InversionImage'].includes(name) ||
      name === 'Reflect' && args[1]?.kind === 'curve' && args[1].equation.kind === 'conic')
    if (inverse && (value.kind === 'point' || value.kind === 'curve')) {
      const inversion = inversionArguments(args[1], args[2], name === 'NegativeInvert')
      const mirror = args[1]
      const reference = mirror.kind === 'point' ? this.points.get(mirror)?.key ??
        (call ? expressionSource(call.arguments[1]) : `${key}/center`) :
        mirror.kind === 'curve' ? this.curves.get(mirror.equation) ?? `${key}/circle` : key
      const id = `${name === 'NegativeInvert' ? 'negative:' : ''}${mirror.kind}:${reference}${mirror.kind === 'point' ?
        `:radius:${call ? expressionSource(call.arguments[2]) : key}` : ''}`
      if (value.kind === 'point' && args[0]?.kind === 'point') return this.inversePoint(args[0], value, id)
      if (value.kind === 'curve' && args[0]?.kind === 'curve') {
        const source = args[0], incidence = this.incidence.get(source.equation)
        const through = [...this.points].flatMap(([point, identity]) => {
          const partner = this.invertedPoints.get(point)?.get(id)
          return partner && incidence && identity.curves.has(incidence) ? [partner] : []
        })
        this.curve(value, key, through)
        this.invertedCurves.push({ source, image: value, key: id, inversion })
        return value
      }
    }
    // Tangent selections already carry the identity of their tracked list item.
    if (['Tangent', 'ExternalTangent', 'InternalTangent', 'Apollonius'].includes(name)) return value
    // Extracted sides retain the original edge's identity and known incidence.
    if (name === 'Side' && args[0]?.kind === 'polygon') return value
    if (name === 'Vertex' && value.kind === 'point' && args[0]?.kind === 'polygon' && args[1]?.kind === 'number') {
      const edges = args[0].edges, index = args[1].value - 1
      return this.point(value, [edges[index], edges[(index + edges.length - 1) % edges.length]])
    }
    if (value.kind === 'curve') {
      let through: readonly Value[] = []
      if (['Line', 'Segment', 'Ray', 'Conic'].includes(name)) through = args.filter(arg => arg.kind === 'point')
      if (['ParallelLine', 'PerpendicularLine', 'AngleBisector', 'ExternalAngleBisector'].includes(name)) through = [args[name.endsWith('AngleBisector') ? 1 : 0]]
      if (name === 'Ellipse' || name === 'Hyperbola') through = [args[2]]
      if (name === 'Circle' || name === 'Circumcircle') through = args.length === 3 ? args : args[1]?.kind === 'point' ? [args[1]] : []
      if (['Arc', 'ComplementArc', 'MinorArc', 'MajorArc'].includes(name) && value.equation.kind === 'conic') {
        const arc = value.equation.arc
        through = args.filter((arg, index) => index !== 1 || arg.kind === 'point' && withinArc(arg.point, arc))
      }
      if (name === 'Polar' && args[0]?.kind === 'point' && args[1]?.kind === 'curve') {
        if (this.isPointOnCurve(args[0], args[1].equation)) through = [args[0]]
      }
      this.curve(value, key, through)
    } else if (value.kind === 'polygon') {
      value.edges.forEach((edge, i) => {
        const through = name === 'Polygon' || name === 'Triangle' ? [args[i], args[(i + 1) % args.length]] :
          name === 'RegularPolygon' ? [
            ...(i === 0 || i === value.edges.length - 1 ? [args[0]] : []),
            ...(i === 0 || i === 1 ? [args[1]] : []),
          ] : name === 'RegularPolygonByCenter' && (i === 0 || i === value.edges.length - 1) ? [args[1]] : []
        this.curve(edge, `${key}/edge${i}`, through)
      })
    } else if (value.kind === 'point') {
      let on = name === 'Point' ? args[0] : name === 'Foot' || name === 'ClosestPoint' ? args[1] : undefined
      if (name === 'Foot' && args.length === 3) {
        on = evaluateLine(args.slice(1), 'line')
        this.curve(on, `${key}/line`, args.slice(1))
      }
      this.point(value, on?.kind === 'curve' ? [on] : [])
      if (name === 'Point' && on?.kind === 'curve') {
        for (const pair of this.invertedCurves) {
          if (pair.image.equation !== on.equation) continue
          const original = invertPoint(value.point, pair.inversion)
          if (original) this.inversePoint(value, { kind: 'point', point: original }, pair.key)
        }
      }
    }
    return value
  }

  private inversePoint(source: PointValue, value: PointValue, key: string): PointValue {
    const cached = this.invertedPoints.get(source)?.get(key)
    if (cached) return cached
    const remember = (a: PointValue, b: PointValue) => {
      const values = this.invertedPoints.get(a) ?? new Map<string, PointValue>()
      values.set(key, b); this.invertedPoints.set(a, values)
    }
    remember(source, value); remember(value, source)
    this.point(value)
    for (const pair of this.invertedCurves) {
      if (pair.key !== key) continue
      if (this.isPointOnCurve(source, pair.source.equation)) this.point(value, [pair.image])
      if (this.isPointOnCurve(source, pair.image.equation)) this.point(value, [pair.source])
    }
    const identity = this.points.get(source)
    if (identity?.key && this.definedSet.has(source)) this.define(value, `${identity.key}/inverse/${key}`)
    return value
  }

  apollonius(args: readonly Value[], callKey: string): readonly CurveValue[] | null {
    const identified = args.map((value, i) => {
      if (value.kind === 'point') {
        this.point(value)
        return { value, id: this.points.get(value)!.key ??= `${callKey}/point${i}` }
      }
      const curve = value as CurveValue
      return { value, id: this.curves.get(curve.equation) ?? `${callKey}/curve${i}` }
    }).sort((a, b) => a.id.localeCompare(b.id))
    const key = JSON.stringify(['apollonius', ...identified.map(o => o.id)])
    const cached = this.solvedTangents.get(key)
    if (cached !== undefined) return cached
    const objects = identified.map(o => apolloniusObject(o.value)!)
    const found = apolloniusCircles(objects)
    if (found === null) { this.solvedTangents.set(key, null); return null }
    const frames = identified.map(o => o.value.kind === 'point' ? circleWithRadius(o.value.point, 0) : o.value as CurveValue)
    const centers = found.map(o => ({ ...o.center, radius: o.radius }))
    const ordered = trackIntersections(frames[0], frames[1], centers, this.previous.pairs.get(key), 8)
    this.pairs.set(key, ordered.track)
    const items = ordered.points.map(center => {
      const item = found[centers.findIndex(p => p === center)]
      const value: CurveValue = { kind: 'curve', ...item.curve }
      const branch = ordered.track.branches.findIndex(b => b.point === center)
      this.curve(value, `${key}/branch${branch}`, identified.flatMap(o => o.value.kind === 'point' ? [o.value] : []))
      return value
    })
    this.solvedTangents.set(key, items)
    return items
  }

  tangents(point: PointValue, source: CurveValue, callKey: string): readonly CurveValue[] {
    this.point(point)
    const pointId = this.points.get(point)!.key ??= `${callKey}/point`
    const curveId = this.curves.get(source.equation) ?? `${callKey}/curve`
    const key = JSON.stringify(['tangent', pointId, curveId])
    const cached = this.solvedTangents.get(key)
    if (cached) return cached
    const found = tangentLines(point.point, source)
    return this.trackTangents(found, key, source, point.point, [point])
  }

  commonTangents(first: CurveValue, second: CurveValue, callKey: string): readonly CurveValue[] | null {
    let a = first, b = second
    let aid = this.curves.get(a.equation) ?? `${callKey}/first`
    let bid = this.curves.get(b.equation) ?? `${callKey}/second`
    if (aid > bid) { [a,b] = [b,a]; [aid,bid] = [bid,aid] }
    const key = JSON.stringify(['common-tangent', aid, bid])
    const cached = this.solvedTangents.get(key)
    if (cached !== undefined) return cached
    const found = commonTangentLines(a, b)
    if (found === null) { this.solvedTangents.set(key, null); return null }
    return this.trackTangents(found, key, a, b, [])
  }

  private trackTangents(found: readonly Tangency[], key: string, first: Curve, second: Curve | Point,
    through: readonly Value[]): readonly CurveValue[] {
    const { track } = trackIntersections(first, second,
      found.map(item => item.contact), this.previous.pairs.get(key))
    this.pairs.set(key, track)
    const remaining = [...found]
    const items: CurveValue[] = []
    track.branches.forEach((branch, index) => {
      if (!branch.visible) return
      const match = remaining.findIndex(item => item.contact === branch.point)
      const [{ curve }] = remaining.splice(match, 1)
      const value: CurveValue = { kind: 'curve', ...curve }
      this.curve(value, `${key}/branch${index}`, through)
      items.push(value)
    })
    this.solvedTangents.set(key, items)
    return items
  }

  // Candidates have already passed the filter and exclude the known prefix.
  // Track overrides per call so the geometric intersection list keeps its order.
  selectIntersection(first: Curve, second: Curve, candidates: readonly PointValue[], index: number, callKey: string, filter: string): PointValue {
    let a = first, b = second
    let aid = this.curves.get(a.equation), bid = this.curves.get(b.equation)
    if (!aid || !bid) return candidates[index]
    if (aid > bid) { [a, b] = [b, a]; [aid, bid] = [bid, aid] }
    const key = JSON.stringify([intersectionSelectionTag, aid, bid, callKey])
    const saved = this.previous.pairs.get(key)
    if (!saved && (!this.chooseIntersection || candidates.length < 2 && !this.selectionOrders.size)) return candidates[index]
    const pair = JSON.stringify([aid, bid])
    const raw = this.solved.get(pair)?.map(value => value.point)
    const baseline = this.pairs.get(pair)
    if (!raw || !baseline) return candidates[index]
    const family = JSON.stringify([aid, bid, filter])
    let order = this.selectionOrders.get(family)
    if (!order) {
      order = { keys: new Set(), selected: new Set(), track: saved && trackIntersections(a, b, raw, saved).track }
      if (this.chooseIntersection) this.selectionOrders.set(family, order)
    } else if (saved && !order.track) {
      // An earlier selector in this pass used the ordinary order. Keep its
      // chosen point and apply that order to this call as well.
      order.track = baseline
    }
    order.keys.add(key)
    const track = order.track ?? baseline
    const available = new Map(candidates.map(value => [value.point, value]))
    const ranked = track.branches.flatMap(branch => branch.visible && available.has(branch.point) ? [available.get(branch.point)!] : [])
    if (ranked.length !== candidates.length) return candidates[index]
    const current = ranked[index]
    const alternatives = this.chooseIntersection && !order.selected.has(current.point)
      ? ranked.filter(value => value !== current && !order.selected.has(value.point)) : []
    const eligible = alternatives.length ? baseline.branches.map(branch => branch.visible &&
      (branch.point === current.point || alternatives.some(value => value.point === branch.point)) ? '1' : '0').join('') : ''
    const choice = alternatives.length ? this.chooseIntersection!(alternatives.length + 1, `${callKey}:${eligible}`) : 0
    const selected = alternatives[choice - 1] ?? current
    order.selected.add(selected.point)
    if (selected !== current) {
      const from = track.branches.findIndex(branch => branch.visible && branch.point === current.point)
      const to = track.branches.findIndex(branch => branch.visible && branch.point === selected.point)
      const branches = track.branches.map((branch, i) => i === from ? track.branches[to] : i === to ? track.branches[from] : branch)
      order.track = { ...track, branches }
    }
    if (order.track) for (const entry of order.keys) {
      this.pairs.set(entry, order.track)
      this.activeTracks.add(entry)
    }
    return selected
  }

  intersections(first: Curve, second: Curve, remember = true): OrderedIntersections | null {
    let a = first, b = second
    let aid = this.curves.get(a.equation), bid = this.curves.get(b.equation)
    if (aid && bid && aid > bid) { [a,b] = [b,a]; [aid,bid] = [bid,aid] }
    const key = aid && bid ? JSON.stringify([aid,bid]) : undefined
    let items = key ? this.solved.get(key) : undefined
    if (items === undefined) {
      const found = a.projective || b.projective ? projectiveIntersections(cpCurve({kind:'curve',...a}),cpCurve({kind:'curve',...b}))?.map(projectivePoint) ?? null : intersectionPoints(a.equation, b.equation)
      if (found === null) items = null
      else {
        const ordered = trackIntersections(a, b, found, key ? (remember ? this.previous : this.history).pairs.get(key) : undefined)
        if (key && remember) this.pairs.set(key, ordered.track)
        items = ordered.points.map(point => this.point({ kind: 'point', point }, [a,b]))
      }
      if (key && remember) this.solved.set(key, items)
    }
    if (items === null) return null
    const trivial: PointValue[] = []
    const remaining = [...items]
    const magnitude = Math.max(curveMagnitude(a), curveMagnitude(b))
    const origin = items[0]?.point
    const extent = items.reduce((r, item) => Math.max(r, Math.hypot(
      item.point.x - origin.x, item.point.y - origin.y)), 0)
    const firstIdentity = this.incidence.get(a.equation) ?? a.equation
    const secondIdentity = this.incidence.get(b.equation) ?? b.equation
    for (const value of this.defined) {
      const selection = this.points.get(value)?.intersectionSelection
      if (selection && (selection[0] === firstIdentity && selection[1] === secondIdentity ||
        selection[0] === secondIdentity && selection[1] === firstIdentity)) continue
      if (!this.isPointOnCurve(value, a.equation) || !this.isPointOnCurve(value, b.equation)) continue
      const p = value.point
      let index = -1, closest = Infinity
      remaining.forEach(({ point: q }, i) => {
        const distance = p.cp || q.cp ? projectiveDistance(lift(p),lift(q)) : Math.hypot(p.x - q.x, p.y - q.y)
        if (p.cp || q.cp) { if (distance < closest && distance < 1e-7) { index = i; closest = distance }; return }
        if (distance < closest && distance <= 1e-7 * extent + 128 * Number.EPSILON *
          Math.max(magnitude, Math.hypot(p.x, p.y), Math.hypot(q.x, q.y))) { index = i; closest = distance }
      })
      if (index < 0) continue
      remaining.splice(index, 1)
      trivial.push(value)
    }
    return { items: [...trivial, ...remaining], trivialCount: trivial.length }
  }
}
