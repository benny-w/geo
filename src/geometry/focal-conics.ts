/* Constructs focal conics with equivalent equations and explicit angular frames. */
import { circleWithRadius } from './circles'
import { closestPoint } from './projection'
import { midpoint } from './points'
import { parameterizeEquation } from './parameterization'
import { centeredConic, parabolicConic } from './polar-conics'
import type { Conic, Curve, Equation, Point } from './types'

// Expand a translated quadratic with symmetric matrix (a,b/2,c) and optional linear terms.
function translatedQuadratic(a: number, b: number, c: number, center: Point, constant: number, linearX = 0, linearY = 0): Equation {
  const d = -2 * a * center.x - b * center.y
  const e = -b * center.x - 2 * c * center.y
  const q: Conic = { a, b, c, d: d + linearX, e: e + linearY,
    f: -(d * center.x / 2 + e * center.y / 2) - linearX * center.x - linearY * center.y + constant }
  const scale = Math.max(...Object.values(q).map(Math.abs))
  return { kind: 'conic', conic: {
    a: a / scale, b: b / scale, c: c / scale, d: q.d / scale, e: q.e / scale, f: q.f / scale,
  } }
}

function properFocalCurve(curve: Curve, hyperbola: boolean): Curve | undefined {
  const equation = curve.equation
  if (equation.kind !== 'conic' || !Object.values(equation.conic).every(Number.isFinite)) return
  // Use the same rank and centered-constant tests as drawing and projection.
  const reduced = parameterizeEquation(equation)
  if (reduced.kind !== 'conic' || !(reduced.l > 0) ||
    !(hyperbola ? reduced.eccentricity > 1 : reduced.eccentricity < 1)) return
  return curve
}

export function focalConic(first: Point, second: Point, through: Point, hyperbola = false): Curve | undefined {
  if ((through.x === first.x && through.y === first.y) ||
    (through.x === second.x && through.y === second.y)) return
  if (first.x === second.x && first.y === second.y) {
    return hyperbola ? undefined : properFocalCurve(circleWithRadius(first,
      Math.hypot(through.x - first.x, through.y - first.y)), false)
  }
  const center = midpoint(first, second)
  const dx = second.x - first.x, dy = second.y - first.y
  const px = through.x - center.x, py = through.y - center.y
  const scale = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(px), Math.abs(py))
  if (!scale || !Number.isFinite(scale)) return
  const separation = Math.hypot(dx / scale, dy / scale)
  if (hyperbola && !separation) return
  const ux = separation ? dx / scale / separation : 1, uy = separation ? dy / scale / separation : 0
  const x = px / scale * ux + py / scale * uy
  const y = -px / scale * uy + py / scale * ux
  const c = separation / 2
  const sum = Math.hypot(x - c, y) + Math.hypot(x + c, y)
  // Rationalize the distance difference to avoid cancellation near the minor axis.
  const a = hyperbola ? Math.abs(x) * (2 * c / sum) : sum / 2
  const bSquared = hyperbola ? (c - a) * (c + a) : (a - c) * (a + c)
  if (!(a > 0) || !(bSquared > 0)) return
  const b = Math.sqrt(bSquared), sign = hyperbola ? -1 : 1
  const xx = bSquared * ux * ux + sign * a * a * uy * uy
  const xy = 2 * ux * uy * (bSquared - sign * a * a)
  const yy = bSquared * uy * uy + sign * a * a * ux * ux
  return properFocalCurve({
    equation: translatedQuadratic(xx, xy, yy, center, -a * a * bSquared * scale * scale),
    parameterization: centeredConic(center, { x: ux * a * scale, y: uy * a * scale },
      { x: -uy * b * scale, y: ux * b * scale }, hyperbola),
  }, hyperbola)
}

export function focusDirectrixParabola(focus: Point, directrix: Extract<Equation, { kind: 'line' }>): Curve | undefined {
  // Directrices use the supporting infinite line even when selected as a segment/ray.
  const foot = closestPoint({ kind: 'line', line: directrix.line }, focus)
  if (!foot) return
  const dx = focus.x - foot.x, dy = focus.y - foot.y
  const distance = Math.hypot(dx, dy)
  if (!distance || !Number.isFinite(distance)) return
  const nx = dx / distance, ny = dy / distance
  const vertex = midpoint(focus, foot)
  const equation = translatedQuadratic(ny * ny, -2 * nx * ny, nx * nx, vertex, 0,
    -2 * distance * nx, -2 * distance * ny)
  return { equation, parameterization: parabolicConic(vertex, { x: -ny, y: nx },
    { x: nx / (2 * distance), y: ny / (2 * distance) }) }
}
