/* Validates slider ranges and snaps finite inputs to their increment or endpoints. */
import { errors } from '../errors'
import { textboxRounding } from '../utils/rounding'

export interface SliderRange { min: number; max: number; increment: number }

export function sliderRange(min: number, max: number, increment?: number): SliderRange {
  const span = max - min
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max || !Number.isFinite(span)) {
    throw errors.sliderBounds()
  }
  if (increment === undefined) {
    // Aim for 1,000 steps, without adding digits beyond the dragged-number policy.
    const magnitude = Math.max(Math.abs(min), Math.abs(max))
    const precisionExponent = Math.floor(Math.log10(magnitude)) - textboxRounding.draggedCoordinates.significantDigits + 1
    // Parse decimal powers consistently across platforms' exponentiation implementations.
    const precision = Number(`1e${precisionExponent}`)
    const target = Math.max(span / 1000, precision, Number.MIN_VALUE)
    increment = Number(`1e${Math.ceil(Math.log10(target))}`) || Number.MIN_VALUE
  }
  if (!Number.isFinite(increment) || increment <= 0 || min + increment === min || max - increment === max) {
    throw errors.sliderIncrement()
  }
  return { min, max, increment }
}

export function sliderValue(range: SliderRange, input = range.min): number {
  const { min, max, increment } = range
  if (input <= min) return min
  if (input >= max) return max
  const steps = Math.round((input - min) / increment)
  const step = Math.min(max, min + steps * increment)
  // Max is always reachable, even for a shorter final interval.
  const value = max - input < Math.abs(step - input) ? max : step
  // Remove arithmetic noise (e.g. 0.1 + 2*0.1) without losing endpoint precision.
  if (value === min || value === max) return value
  const rounded = Number(value.toPrecision(15))
  return Math.max(min, Math.min(max, rounded))
}
