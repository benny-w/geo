/*
 * Formats finite numbers for compact source coordinates and UI results.
 * formatScientific() produces compact exponential notation; formatNumber() rounds
 * to the requested significant digits and chooses decimal or scientific notation.
 */
import { errors } from '../errors'
// Textbox-specific precision policies live in rounding.ts.

export function formatScientific(value: number, precision = 6): string {
  if (!Number.isFinite(value)) throw errors.nonfiniteFormat()
  const [mantissa, exponent] = value.toExponential(precision - 1).split('e')
  return `${Number(mantissa)}e${Number(exponent)}`
}

export function formatNumber(value: number, precision = 6): string {
  if (!Number.isFinite(value)) throw errors.nonfiniteFormat()
  if (value === 0) return '0'
  if (Math.abs(value) < 1e-4 || Math.abs(value) >= 1e6) return formatScientific(value, precision)
  const rounded = Number(value.toPrecision(precision))
  return Math.abs(rounded) >= 1e6 ? formatScientific(value, precision) : String(rounded)
}
