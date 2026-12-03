/* Matches up to four intersections or tangent contacts by minimum total squared motion. Missing branches
 * retain coordinates in a moving curve-pair frame for recovery after disappearance.
 * Records are immutable so document snapshots can share them safely. */
import type { Curve, CurveParameterization, Point } from './types'

interface Frame { origin: Point; axis: Point; scale: number }
interface Branch { point: Point; local: Point; visible: boolean }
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

function localPoint(point: Point, frame: Frame): Point {
  const x = (point.x - frame.origin.x) / frame.scale, y = (point.y - frame.origin.y) / frame.scale
  return { x: x * frame.axis.x + y * frame.axis.y, y: -x * frame.axis.y + y * frame.axis.x }
}

function worldPoint(point: Point, frame: Frame): Point {
  return {
    x: frame.origin.x + frame.scale * (point.x * frame.axis.x - point.y * frame.axis.y),
    y: frame.origin.y + frame.scale * (point.x * frame.axis.y + point.y * frame.axis.x),
  }
}

// Enumerate at most 4! assignments, including partial sets. A greedy match can
// steal another branch's nearest point and swap two indices unnecessarily.
function assignment(previous: readonly Point[], points: readonly Point[]): Map<number, number> {
  const result = new Map<number, number>()
  if (!previous.length || !points.length) return result
  const scale = Math.max(...previous.concat(points).map(p => Math.hypot(p.x, p.y)), 1e-300)
  const costs = previous.map(p => points.map(q =>
    ((p.x - q.x) / scale) ** 2 + ((p.y - q.y) / scale) ** 2))
  const smaller = Math.min(previous.length, points.length), larger = Math.max(previous.length, points.length)
  const oldFirst = previous.length <= points.length
  let bestCost = Infinity, best: number[] = []
  const chosen: number[] = []
  function visit(cost: number) {
    const i = chosen.length
    if (i === smaller) {
      if (cost < bestCost) { bestCost = cost; best = [...chosen] }
      return
    }
    for (let j = 0; j < larger; j++) {
      if (chosen.includes(j)) continue
      chosen.push(j)
      visit(cost + (oldFirst ? costs[i][j] : costs[j][i]))
      chosen.pop()
    }
  }
  visit(0)
  best.forEach((j, i) => result.set(oldFirst ? i : j, oldFirst ? j : i))
  return result
}

export function trackIntersections(first: Curve, second: Curve | Point, points: readonly Point[],
  previous: IntersectionTrack | undefined): { points: Point[]; track: IntersectionTrack } {
  const frame = pairFrame(first, second, previous?.frame)
  // Numerical noise should never turn an unexpectedly oversized set into a
  // factorial amount of work. Ordinary conics have at most four intersections.
  const old = points.length <= 4 && (previous?.branches.length ?? 0) <= 4 ? previous?.branches ?? [] : []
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
