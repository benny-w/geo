/* Native circles/arcs and short analytic functions, never sampled coordinate dumps. */
import { centeredRhs, reduceConic, toLocal, toWorld } from '../../geometry/conic-analysis'
import type { Conic, CurvePath, Point } from '../../geometry/types'
import { number, pair } from './names'

export function nativePath(path: CurvePath, point: (point: Point) => string): string {
  switch (path.kind) {
    case 'polyline': return path.points.map(point).join('--')
    case 'point': return `circle(${point(path.point)}, 0)`
    case 'arc': {
      if (Math.abs(path.sweep) >= 2 * Math.PI - 1e-12) return `circle(${point(path.center)}, ${number(path.radius)})`
      return `arc(${point(path.center)}, ${number(path.radius)}, ${number(path.start * 180 / Math.PI)}, ${number((path.start + path.sweep) * 180 / Math.PI)})`
    }
    case 'ellipse': {
      const center = point(path.center)
      if (Math.abs(path.rx - path.ry) <= 128 * Number.EPSILON * Math.max(path.rx, path.ry)) return `circle(${center}, ${number(path.rx)})`
      const ellipse = `ellipse(${center}, ${number(path.rx)}, ${number(path.ry)})`
      return path.angle ? `rotate(${number(path.angle * 180 / Math.PI)}, ${center})*${ellipse}` : ellipse
    }
    case 'quadratic': {
      const control = (p: Point) => pair({ x: p.x + (path.control.x - p.x) * 2 / 3, y: p.y + (path.control.y - p.y) * 2 / 3 })
      return `${point(path.start)}..controls ${control(path.start)} and ${control(path.end)}..${point(path.end)}`
    }
  }
}

export function analyticConicPaths(conic: Conic, paths: readonly CurvePath[], name: string,
  unique: (name: string) => string, point: (point: Point) => string): { definitions: string[]; expressions: string[] } {
  const axes = reduceConic(conic), q = axes.local
  const definitions: string[] = []
  const expressions = paths.map((path, index) => {
    if (path.kind !== 'polyline' || Math.abs(q.c) <= axes.epsilon) return nativePath(path, point)
    const x = -q.d / (2 * q.a), y = -q.e / (2 * q.c)
    const rhs = centeredRhs(q.f, q.d * x / 2, q.e * y / 2)
    const rx2 = rhs / q.a, ry2 = rhs / q.c
    if (!rhs || (rx2 > 0) === (ry2 > 0)) return nativePath(path, point)
    const first = toLocal(axes, path.points[0]), last = toLocal(axes, path.points.at(-1)!)
    const horizontal = rx2 > 0, rx = Math.sqrt(Math.abs(rx2)), ry = Math.sqrt(Math.abs(ry2))
    const sign = Math.sign(horizontal ? first.x - x : first.y - y)
    const parameter = (p: Point) => Math.asinh(horizontal ? (p.y - y) / ry : (p.x - x) / rx)
    const fn = unique(`${name}_branch${index + 1}`)
    const position = horizontal ? `(${number(sign * rx)}*cosh(t), ${number(ry)}*sinh(t))` :
      `(${number(rx)}*sinh(t), ${number(sign * ry)}*cosh(t))`
    definitions.push(`pair ${fn}(real t) { return ${point(toWorld(axes, x, y))} + rotate(${number(axes.angle * 180 / Math.PI)})*${position}; }`)
    return `graph(${fn}, ${number(parameter(first))}, ${number(parameter(last))}, n=200)`
  })
  return { definitions, expressions }
}
