/* Triangle centers built from shared constructions and ETC coordinates.
 * Work in a translated, scaled frame so that world
 * offsets and very small triangles do not dominate the calculations. */
import { intersectionPoints } from './intersections'
import { angleBisector, lineThroughPoints, perpendicularBisector, perpendicularLine } from './lines'
import { midpoint, reflectPoint } from './points'
import { closestPoint } from './projection'
import type { LineCurve, Point, Triangle } from './types'
import { triangleFrame } from './triangle-frame'
import { coordinateTriangleCenter } from './triangle-center-coordinates'

// X(30), the Euler infinity point, has no finite Cartesian position.
export const supportedTriangleCenters: readonly number[] = Array.from({ length: 200 }, (_, i) => i + 1).filter(index => index !== 30)
const epsilon = 128 * Number.EPSILON
const medialCenters = new Map([[117, 102], [118, 103], [119, 104], [120, 105], [121, 106],
  [122, 107], [123, 108], [124, 109], [126, 111], [127, 112]])
const midpointCenters = new Map([[156, [26, 155]]])
const reflectedCenters = new Map([[149, [20, 104]], [150, [20, 103]], [151, [20, 109]],
  [152, [20, 101]], [153, [20, 100]]])

function through(first: Point, second: Point): LineCurve | null {
  const line = lineThroughPoints(first, second)
  return line && {
    equation: { kind: 'line', line },
    parameterization: { kind: 'line', origin: first, direction: { x: second.x - first.x, y: second.y - first.y } },
  }
}

function meet(first: LineCurve | null, second: LineCurve | null): Point | undefined {
  if (!first || !second) return undefined
  return intersectionPoints(first.equation, second.equation)?.[0]
}

function incenter([a, b, c]: Triangle): Point | undefined {
  return meet(angleBisector(b, a, c), angleBisector(a, b, c))
}

function centroid([a, b, c]: Triangle): Point | undefined {
  return meet(through(a, midpoint(b, c)), through(b, midpoint(c, a)))
}

function circumcenter([a, b, c]: Triangle): Point | undefined {
  return meet(perpendicularBisector(a, b), perpendicularBisector(a, c))
}

function orthocenter([a, b, c]: Triangle): Point | undefined {
  return meet(perpendicularLine(a, through(b, c)!), perpendicularLine(b, through(c, a)!))
}

function symmedian([a, b, c]: Triangle): Point | undefined {
  const first = reflectPoint(midpoint(b, c), angleBisector(b, a, c)!.equation.line)!
  const second = reflectPoint(midpoint(c, a), angleBisector(c, b, a)!.equation.line)!
  return meet(through(a, first), through(b, second))
}

function contactCenter(triangle: Triangle, nagel: boolean): Point | undefined {
  const [a, b, c] = triangle, i = incenter(triangle)
  if (!i) return undefined
  const contact = (first: Point, second: Point): Point => {
    const foot = closestPoint(through(first, second)!.equation, i)!
    // The excircle contact is the incircle contact reflected in the side midpoint.
    return nagel ? reflectPoint(foot, midpoint(first, second))! : foot
  }
  return meet(through(a, contact(b, c)), through(b, contact(c, a)))
}

function mittenpunkt([a, b, c]: Triangle): Point | undefined {
  const atA = angleBisector(b, a, c)!, atB = angleBisector(a, b, c)!
  const exA = meet(atA, perpendicularLine(b, atB))
  const exB = meet(atB, perpendicularLine(a, atA))
  return exA && exB ? meet(through(exA, midpoint(b, c)), through(exB, midpoint(c, a))) : undefined
}

function isogonic(triangle: Triangle, inward: boolean): Point | undefined {
  const [a, b, c] = triangle
  const orientation = Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  const height = (inward ? 1 : -1) * orientation * Math.sqrt(3) / 2
  const cevians = triangle.map((vertex, index) => {
    const first = triangle[(index + 1) % 3], second = triangle[(index + 2) % 3]
    const middle = midpoint(first, second)
    const apex = {
      x: middle.x - height * (second.y - first.y),
      y: middle.y + height * (second.x - first.x),
    }
    // In an equilateral triangle all three inward apices equal their vertices;
    // X(14) has no unique value. Ignore a collapsed cevian in other triangles.
    return Math.hypot(apex.x - vertex.x, apex.y - vertex.y) <= epsilon ? null : through(vertex, apex)
  })
  for (let i = 0; i < cevians.length; i++) for (let j = i + 1; j < cevians.length; j++) {
    const point = meet(cevians[i], cevians[j])
    if (point) return point
  }
  return undefined
}

function center(triangle: Triangle, index: number): Point | undefined {
  const [a, b, c] = triangle
  const medial = medialCenters.get(index)
  if (medial !== undefined) return center([midpoint(b, c), midpoint(c, a), midpoint(a, b)], medial)
  const pair = midpointCenters.get(index) ?? reflectedCenters.get(index)
  if (pair) {
    const first = center(triangle, pair[0]), second = center(triangle, pair[1])
    return first && second ? midpointCenters.has(index) ? midpoint(first, second) : reflectPoint(first, second) : undefined
  }
  switch (index) {
    case 1: return incenter(triangle)
    case 2: return centroid(triangle)
    case 3: return circumcenter(triangle)
    case 4: return orthocenter(triangle)
    case 5: {
      const o = circumcenter(triangle), h = orthocenter(triangle)
      return o && h ? midpoint(o, h) : undefined
    }
    case 6: return symmedian(triangle)
    case 7: return contactCenter(triangle, false)
    case 8: return contactCenter(triangle, true)
    case 9: return mittenpunkt(triangle)
    case 10: return incenter([midpoint(b, c), midpoint(c, a), midpoint(a, b)])
    case 13: return isogonic(triangle, false)
    case 14: return isogonic(triangle, true)
    case 20: {
      const o = circumcenter(triangle), h = orthocenter(triangle)
      return o && h ? reflectPoint(h, o) : undefined
    }
    case 40: {
      const i = incenter(triangle), o = circumcenter(triangle)
      return i && o ? reflectPoint(i, o) : undefined
    }
    default: return coordinateTriangleCenter(triangle, index)
  }
}

function construct(vertices: Triangle, calculate: (triangle: Triangle) => Point | undefined): Point | undefined {
  const frame = triangleFrame(vertices)
  if (!frame) return undefined
  const { origin, scale } = frame
  const local = calculate(frame.vertices)
  if (!local) return undefined
  const point = { x: origin.x + scale * local.x, y: origin.y + scale * local.y }
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined
}

export function triangleCenter(vertices: Triangle, index: number): Point | undefined {
  return construct(vertices, triangle => center(triangle, index))
}

export function brocardPoint(vertices: Triangle, index: 1 | 2): Point | undefined {
  return construct(vertices, triangle => {
    const [a2, b2, c2] = triangle.map((_, i) => {
      const b = triangle[(i + 1) % 3], c = triangle[(i + 2) % 3]
      return (b.x - c.x) ** 2 + (b.y - c.y) ** 2
    })
    // Barycentrics in vertex order: a²c² : a²b² : b²c², and a²b² : b²c² : a²c².
    const weights = index === 1 ? [a2 * c2, a2 * b2, b2 * c2] : [a2 * b2, b2 * c2, a2 * c2]
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    return {
      x: triangle.reduce((sum, point, i) => sum + point.x * weights[i], 0) / total,
      y: triangle.reduce((sum, point, i) => sum + point.y * weights[i], 0) / total,
    }
  })
}

export function excenter(vertices: Triangle): Point | undefined {
  return construct(vertices, ([a, b, c]) => {
    const atA = angleBisector(b, a, c), atB = angleBisector(a, b, c)
    return atA && atB ? meet(atA, perpendicularLine(b, atB)) : undefined
  })
}

export function fermatPoint(vertices: Triangle): Point | undefined {
  return construct(vertices, triangle => {
    for (let i = 0; i < 3; i++) {
      const vertex = triangle[i], a = triangle[(i + 1) % 3], b = triangle[(i + 2) % 3]
      const ux = a.x - vertex.x, uy = a.y - vertex.y, vx = b.x - vertex.x, vy = b.y - vertex.y
      const lengths = Math.hypot(ux, uy) * Math.hypot(vx, vy)
      if (ux * vx + uy * vy <= (-0.5 + epsilon) * lengths) return vertex
    }
    return center(triangle, 13)
  })
}
