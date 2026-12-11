/* Matches intersections, tangent contacts, or up to eight circle centers by minimum total squared motion. Missing branches
 * retain coordinates in a moving curve-pair frame for recovery after disappearance.
 * Records are immutable so document snapshots can share them safely. */
import type { Curve, CurveParameterization, Point } from './types'
import { lift, projectiveDistance } from './projective'
import { abs, sub, type Complex } from './complex'

interface TrackedPoint extends Point { radius?: number; complexRadius?: Complex }
interface Frame { origin: Point; axis: Point; scale: number }
interface Branch { point: TrackedPoint; local: TrackedPoint; visible: boolean }
export interface IntersectionTrack {
  frame: Frame
  branches: readonly Branch[]
}
export interface IntersectionHistory {
  pairs: ReadonlyMap<string, IntersectionTrack>
}

export function emptyIntersectionHistory(): IntersectionHistory {
  return { pairs: new Map() }
}

function anchor(frame: CurveParameterization): Point | undefined {
  switch (frame.kind) {
    case 'line': return frame.origin
    case 'conic': return frame.focus
    case 'parallel': case 'crossing': return frame.center
    case 'empty': return undefined
  }
}

function size(frame: CurveParameterization): number {
  switch (frame.kind) {
    case 'line': return Math.hypot(frame.direction.x, frame.direction.y)
    case 'conic': return Math.abs(frame.l)
    case 'parallel': return Math.hypot(frame.offset.x, frame.offset.y)
    default: return 0
  }
}

export function curveMagnitude(curve: Curve): number {
  const point = anchor(curve.parameterization)
  return Math.max(point ? Math.hypot(point.x, point.y) : 0, size(curve.parameterization))
}

function pairFrame(first: Curve, second: Curve | Point, previous?: Frame): Frame {
  const a = anchor(first.parameterization)
  const b = 'parameterization' in second ? anchor(second.parameterization) : second
  if (!a || !b) return previous ?? { origin: { x: 0, y: 0 }, axis: { x: 1, y: 0 }, scale: 1 }
  const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy)
  const secondSize = 'parameterization' in second ? size(second.parameterization) : 0
  const scale = Math.max(distance, size(first.parameterization), secondSize) || previous?.scale || 1
  return {
    origin: { x: a.x / 2 + b.x / 2, y: a.y / 2 + b.y / 2 }, scale,
    axis: distance > 1e-10 * scale ? { x: dx / distance, y: dy / distance } : previous?.axis ?? { x: 1, y: 0 },
  }
}

function localPoint(point: TrackedPoint, frame: Frame): TrackedPoint {
  if (point.cp) return point
  const x = (point.x - frame.origin.x) / frame.scale, y = (point.y - frame.origin.y) / frame.scale
  return { x: x * frame.axis.x + y * frame.axis.y, y: -x * frame.axis.y + y * frame.axis.x,
    ...(point.radius === undefined ? {} : { radius: point.radius / frame.scale }) }
}

function worldPoint(point: TrackedPoint, frame: Frame): TrackedPoint {
  if (point.cp) return point
  return {
    ...(point.radius === undefined ? {} : { radius: point.radius * frame.scale }),
    x: frame.origin.x + frame.scale * (point.x * frame.axis.x - point.y * frame.axis.y),
    y: frame.origin.y + frame.scale * (point.x * frame.axis.y + point.y * frame.axis.x),
  }
}

// Match the whole set, including partial sets. Radius distinguishes concentric
// circle solutions; ordinary intersection and tangent points omit it.
function assignment(previous: readonly TrackedPoint[], points: readonly TrackedPoint[]): Map<number, number> {
  const result = new Map<number, number>()
  if (!previous.length || !points.length) return result
  const scale = Math.max(...previous.concat(points).map(p => Math.hypot(p.x, p.y, p.radius ?? 0)), 1e-300)
  const costs = previous.map(p => points.map(q => p.cp || q.cp ? projectiveDistance(lift(p),lift(q)) ** 2 +
    (p.complexRadius&&q.complexRadius?(abs(sub(p.complexRadius,q.complexRadius))/Math.max(1,abs(p.complexRadius),abs(q.complexRadius)))**2:0) :
    ((p.x - q.x) / scale) ** 2 + ((p.y - q.y) / scale) ** 2 + (((p.radius ?? 0) - (q.radius ?? 0)) / scale) ** 2))
  const smaller = Math.min(previous.length, points.length), larger = Math.max(previous.length, points.length)
  const oldFirst = previous.length <= points.length
  // Bitmask dynamic programming also handles the eight Apollonius circles.
  const memo = new Map<number, { cost: number; choice: number }>()
  function best(mask: number, i: number): number {
    if (i === smaller) return 0
    const known = memo.get(mask)
    if (known) return known.cost
    let cost = Infinity, choice = -1
    for (let j = 0; j < larger; j++) {
      if (mask & (1 << j)) continue
      const next = (oldFirst ? costs[i][j] : costs[j][i]) + best(mask | (1 << j), i + 1)
      if (next < cost) { cost = next; choice = j }
    }
    memo.set(mask, { cost, choice })
    return cost
  }
  best(0, 0)
  let mask = 0
  for (let i = 0; i < smaller; i++) {
    const j = memo.get(mask)!.choice
    result.set(oldFirst ? i : j, oldFirst ? j : i)
    mask |= 1 << j
  }
  return result
}

export function trackIntersections(first: Curve, second: Curve | Point, points: readonly TrackedPoint[],
  previous: IntersectionTrack | undefined, limit = 4): { points: Point[]; track: IntersectionTrack } {
  const frame = pairFrame(first, second, previous?.frame)
  // Numerical noise should never turn an unexpectedly oversized set into a
  // unbounded amount of work. Ordinary conics have at most four intersections.
  const old = points.length <= limit && (previous?.branches.length ?? 0) <= limit ? previous?.branches ?? [] : []
  const predictions = old.map(branch => branch.visible
    ? branch.point : worldPoint(branch.local, frame))
  const matches = assignment(predictions, points)
  const branches: Branch[] = old.map((branch, index) => {
    const found = matches.get(index)
    if (found === undefined) return { ...branch, visible: false }
    const point = points[found]
    return { point, local: localPoint(point, frame), visible: true }
  })
  const used = new Set(matches.values())
  points.forEach((point, index) => {
    if (!used.has(index)) branches.push({ point, local: localPoint(point, frame), visible: true })
  })
  return {
    points: branches.filter(branch => branch.visible).map(branch => branch.point),
    track: { frame, branches },
  }
}
