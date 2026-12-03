/* Portable identifiers and shared world-coordinate references in exported source. */
import type { Point } from '../../geometry/types'
import { formatNumber } from '../../utils/format-number'

export const number = (value: number) => formatNumber(value, 5)
export const pair = (point: Point) => `(${number(point.x)}, ${number(point.y)})`

const reserved = `and or not if else for while do break continue return new import include access from
  as struct typedef public private restricted static explicit operator this null true false default unravel
  controls tension atleast curl bool3 nullframe nullpath nullpen inf nan VERSION
  realMin realMax intMin intMax realEpsilon realDigits
  bool int real pair triple transform path guide pen picture frame string file void cycle
  draw fill filldraw dot label circle ellipse arc graph rotate shift scale unitsize size
  clip box rgb colors fontsize linewidth linetype solid dotted dashed roundcap roundjoin
  white black red green blue orange cyan magenta yellow gray grey N S E W NE NW SE SW
  pi I infinity currentpicture currentpen defaultpen dotfactor dotfilltype opacity evenodd reverse
  cos sin cosh sinh sqrt exp log tan dir length point min max usepackage texpreamble axisPen tickPen px cm
  Label NoAlign Fill NoFill CCW CW bp pt mm inch inches up down left right twopi unitcircle unitsquare
  Align identity zeroTransform undefined sqrtEpsilon stdin stdout ENE NNE NNW WNW WSW SSW SSE ESE`.split(/\s+/)

export function createNames() {
  const used = new Set(reserved)
  return (original: string) => {
    let base = original.replace(/'/g, '_prime').replace(/[^a-zA-Z0-9_]+/g, '_').replace(/_+/g, '_').replace(/_+$/g, '') || 'object'
    if (!/^[A-Za-z_]/.test(base)) base = `object_${base}`
    let name = base, index = 2
    while (used.has(name)) name = `${base}_${index++}`
    used.add(name)
    return name
  }
}

export function createPointReferences() {
  const points = new Map<string, string>()
  const key = (point: Point) => `${point.x},${point.y}`
  return {
    add(point: Point, name: string) { if (!points.has(key(point))) points.set(key(point), name) },
    at(point: Point) { return points.get(key(point)) ?? pair(point) },
    // Clipping a segment can perturb its endpoint by a few floating-point ulps.
    endpoint(point: Point) {
      if (points.has(key(point))) return points.get(key(point))!
      for (const [coordinates, name] of points) {
        const [x, y] = coordinates.split(',').map(Number)
        if (Math.hypot(point.x - x, point.y - y) <= 32 * Number.EPSILON * Math.max(1, Math.abs(x), Math.abs(y))) return name
      }
      return pair(point)
    },
  }
}
