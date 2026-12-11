/* Pairwise distances classify ordered point configurations up to all isometries. */
import type { Curve, Point } from './types'
import { transformCurve, translation } from './transformations'
import { affine, distanceSquared, lift, normalize } from './projective'
import { abs, div, mul, sqrt, sub, sum, type Complex } from './complex'

export interface ConfigurationSymmetries {
  countRotations?: boolean
  countReflections?: boolean
  countTranslations?: boolean
}

export function configurationCenter(points: readonly Point[]): Point {
  if (!points.length) return { x: 0, y: 0 }
  const first = points[0]
  return { x: first.x + points.reduce((sum, p) => sum + (p.x - first.x) / points.length, 0),
    y: first.y + points.reduce((sum, p) => sum + (p.y - first.y) / points.length, 0) }
}

export function configurationDistances(points: readonly Point[]): number[] {
  const distances = [points.length]
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      distances.push(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y))
    }
  }
  return distances
}

export function sameConfiguration(first: readonly number[], second: readonly number[]): boolean {
  return first.length === second.length && first[0] === second[0] && first.every((value, i) =>
    Math.abs(value - second[i]) <= 1e-7 + 1e-6 * Math.max(Math.abs(value), Math.abs(second[i])))
}

export function configurationSignature(points: readonly Point[], options: ConfigurationSymmetries = {}): number[] {
  if (points.some(p => p.cp)) return complexConfigurationSignature(points,options)
  const signature = configurationDistances(points)
  const center = configurationCenter(points)
  if (options.countTranslations) signature.push(center.x, center.y)
  const first = points[0]
  const second = first && points.find(p => Math.hypot(p.x - first.x, p.y - first.y) > 1e-8)
  if (first && second) {
    const length = Math.hypot(second.x - first.x, second.y - first.y)
    const u = { x: (second.x - first.x) / length, y: (second.y - first.y) / length }
    if (options.countRotations) signature.push(u.x, u.y)
    if (options.countReflections) {
      const heights = points.map(p => u.x * (p.y - first.y) - u.y * (p.x - first.x))
      const height = heights.find(h => Math.abs(h) > 1e-7)
      signature.push(height ? Math.sign(height) : 0)
    }
  }
  return signature
}

function complexConfigurationSignature(points:readonly Point[],options:ConfigurationSymmetries):number[] {
  const packed=(values:readonly Complex[])=>values.flatMap(z=>[z.re,z.im])
  const homogeneous=points.map(lift)
  if(homogeneous.some(p=>!abs(p[2])))return [points.length,...homogeneous.flatMap(p=>packed(normalize(p)))]
  const p=homogeneous.map(affine),signature=[points.length]
  const squared=homogeneous.flatMap((a,i)=>homogeneous.slice(i+1).map(b=>distanceSquared(a,b)))
  signature.push(...packed(squared))
  const center=[0,1].map(i=>div(sum(p.map(v=>v[i])),p.length))
  if(options.countTranslations)signature.push(...packed(center))
  const first=p[0],second=first&&p.find(q=>abs(sub(q[0],first[0]))+abs(sub(q[1],first[1]))>1e-10)
  if(first&&second) {
    const dx=sub(second[0],first[0]),dy=sub(second[1],first[1]),norm=sqrt(sum([mul(dx,dx),mul(dy,dy)]))
    if(options.countRotations)signature.push(...packed(abs(norm)?[div(dx,norm),div(dy,norm)]:[dx,dy]))
    const areas=p.map(q=>sub(mul(dx,sub(q[1],first[1])),mul(dy,sub(q[0],first[0]))))
    const area=areas.find(z=>abs(z)>1e-10)
    if(options.countReflections&&area)signature.push(...packed([area]))
    // Bilinear distances vanish identically on an isotropic line. Ordered ratios
    // still distinguish its configurations after complex rigid motions.
    if(!squared.some(z=>abs(z)>1e-10)) {
      const axis=abs(dx)>abs(dy)?0:1,delta=axis?dy:dx
      signature.push(...packed(p.map(q=>div(sub(q[axis],first[axis]),delta))))
    }
  }
  return signature
}

export function isCurveTranslation(first: Curve, second: Curve, shift: Point): boolean {
  const moved = transformCurve(first, translation(shift))?.equation, actual = second.equation
  if (!moved || moved.kind !== actual.kind) return false
  const close = (a: number, b: number) => a === b || Number.isFinite(a) && Number.isFinite(b) &&
    Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b))
  const expected = Object.values(moved.kind === 'line' ? moved.line : moved.conic)
  const coefficients = Object.values(actual.kind === 'line' ? actual.line : actual.conic)
  let pivot = 0
  for (let i = 1; i < expected.length; i++) if (Math.abs(expected[i]) > Math.abs(expected[pivot])) pivot = i
  const factor = coefficients[pivot] / expected[pivot]
  if (!Number.isFinite(factor) || !factor || !expected.every((v, i) => close(v * factor, coefficients[i]))) return false
  if (moved.kind === 'line' && actual.kind === 'line') {
    const a = moved.inequality, b = actual.inequality
    return !a && !b || !!a && !!b && a.axis === b.axis && close(a.min, b.min) && close(a.max, b.max)
  }
  if (moved.kind === 'conic' && actual.kind === 'conic') {
    const a = moved.arc, b = actual.arc
    return !a && !b || !!a && !!b && close(a.center.x, b.center.x) && close(a.center.y, b.center.y) &&
      close(a.radius, b.radius) && close(a.start, b.start) && close(a.sweep, b.sweep)
  }
  return false
}
