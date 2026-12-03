/* Triangle radii in a translated, scaled frame, avoiding squared world lengths. */
import { triangleFrame } from './triangle-frame'
import type { Triangle } from './types'

export function triangleRadius(vertices: Triangle, kind: 'inradius' | 'circumradius'): number | undefined {
  const frame = triangleFrame(vertices)
  if (!frame) return undefined
  const [a, b, c] = frame.vertices
  const ab = Math.hypot(b.x - a.x, b.y - a.y)
  const ac = Math.hypot(c.x - a.x, c.y - a.y)
  const bc = Math.hypot(c.x - b.x, c.y - b.y)
  const local = kind === 'inradius' ? frame.twiceArea / (ab + ac + bc) : ab * ac * bc / (2 * frame.twiceArea)
  const radius = local * frame.scale
  return Number.isFinite(radius) ? radius : undefined
}
