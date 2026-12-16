/*
 * Formats evaluated values for result tags and their full-precision details.
 * formatValue() handles lists, numbers, points, angles, regions, polygon areas, lines, segment lengths, circles, and general conics;
 * terms() joins signed polynomial terms; normalized() removes a common scale;
 * squaredCoordinate() writes a circle's translated coordinate.
 */
import type { Value } from '../language/types'
import { regionArea } from '../geometry/regions'
import { angleDegrees } from '../geometry/angles'
import { formatTagNumber } from './rounding'
import { formatNumber } from './format-number'
import { conditionsHold } from '../geometry/conditions'
import type { Complex } from '../geometry/complex'
import { pointClass } from '../geometry/projective'

type NumberFormatter = (value: number) => string

function terms(coefficients: number[], symbols: string[], format: NumberFormatter): string {
  let text = ''
  coefficients.forEach((coefficient, index) => {
    if (coefficient === 0) return
    const magnitude = Math.abs(coefficient)
    const symbol = symbols[index]
    const value = magnitude === 1 && symbol ? '' : format(magnitude)
    const sign = coefficient < 0 ? '-' : text ? '+' : ''
    text += `${sign}${value}${symbol}`
  })
  return text || '0'
}

function normalized(coefficients: number[]): number[] {
  const divisor = coefficients.find(value => value !== 0)
  if (divisor === undefined) return coefficients
  const scaled = coefficients.map(value => value / divisor)
  return scaled.every((value, index) => Number.isFinite(value) &&
    (value !== 0 || coefficients[index] === 0)) ? scaled : coefficients
}

function squaredCoordinate(symbol: string, center: number, format: NumberFormatter): string {
  return center === 0 ? `${symbol}^2` :
    `(${symbol}${center < 0 ? '+' : '-'}${format(Math.abs(center))})^2`
}

export function formatValue(value: Value, format: NumberFormatter = formatTagNumber): string {
  const complex = (z: Complex): string => z.im === 0 ? format(z.re) : z.re === 0 ? `${format(z.im)}i` : `${format(z.re)}${z.im < 0 ? '' : '+'}${format(z.im)}i`
  if (value.kind === 'trace') return `Trace(${formatValue(value.object, format)})`
  if (value.kind === 'condition') return value.residuals.every(row => row.satisfied ?? conditionsHold([row])) ? 'true' : 'false'
  if (value.kind === 'list') return `[${value.items.map(item => formatValue(item, format)).join(',')}]`
  if (value.kind === 'number') return value.complex ? complex(value.complex) : format(value.value)
  if (value.kind === 'point' && value.point.cp) return `CP[${value.point.cp.map(complex).join(':')}] (${pointClass(value.point.cp)})`
  if (value.kind === 'curve' && value.projective) return `${value.projective.kind === 'line' ? 'CP line' : 'CP conic'}[${value.projective.coefficients.map(complex).join(':')}]`
  if (value.kind === 'angle' && value.complexClass) return `exp(2iθ)=${complex(value.complexClass)}`
  if (value.kind === 'angle') return `${format(angleDegrees(value))}°`
  if (value.kind === 'point') return `(${format(value.point.x)},${format(value.point.y)})`
  if (value.kind === 'polygon') {
    const area = regionArea(value.region)
    return Number.isFinite(area) ? format(area) : String(area)
  }
  if (value.kind === 'region') return `Region(${value.points.map(point => `(${format(point.x)},${format(point.y)})`).join(',')})`
  const equation = value.equation
  if (equation.kind === 'line') {
    const { a, b, c } = equation.line
    const range = equation.inequality
    if (range && Number.isFinite(range.min) && Number.isFinite(range.max)) {
      const slope = range.axis === 'x' ? a / b : b / a
      return format((range.max - range.min) * Math.hypot(1, slope))
    }
    const [x, y, constant] = normalized([a, b, c])
    const line = `${terms([x, y], ['x', 'y'], format)} = ${format(constant)}`
    if (!range) return line
    return `${line}, ${range.axis}${Number.isFinite(range.min) ? `>=${format(range.min)}` : `<=${format(range.max)}`}`
  }
  const { a, b, c, d, e, f } = equation.conic
  if (a !== 0 && a === c && b === 0) {
    const x = -d / a / 2
    const y = -e / a / 2
    const radiusSquared = x * x + y * y - f / a
    if ([x, y, radiusSquared].every(Number.isFinite)) {
      return `${squaredCoordinate('x', x, format)}+${squaredCoordinate('y', y, format)} = ${format(radiusSquared)}`
    }
  }
  return `${terms(normalized([a, b, c, d, e, f]), ['x^2', 'xy', 'y^2', 'x', 'y', ''], format)} = 0`
}

export function formatDistance(value: number, decimalPlaces?: number): string {
  if (decimalPlaces !== undefined) return value.toFixed(decimalPlaces)
  return value !== 0 && (Math.abs(value) < 0.01 || Math.abs(value) >= 1e6) ?
    formatNumber(value) : value.toFixed(2)
}
