/*
 * Centralizes textbox rounding policies. formatTagNumber() limits tag precision
 * and decimal places (including scientific mantissas); formatDraggedCoordinate()
 * preserves four significant digits for coordinates written into source.
 * Full-precision tag tooltips use String() and bypass rounding.
 */
import { formatNumber, formatScientific } from './format-number'

export const textboxRounding = {
  tags: { significantDigits: 6, decimalPlaces: 2, subunitSignificantDigits: 2 },
  draggedCoordinates: { significantDigits: 4 },
} as const

export function formatTagNumber(value: number): string {
  const { significantDigits, decimalPlaces, subunitSignificantDigits } = textboxRounding.tags
  const magnitude = Math.abs(value)
  const precision = magnitude < 1 ? subunitSignificantDigits :
    Math.min(significantDigits, Math.floor(Math.log10(magnitude)) + 1 + decimalPlaces)
  const text = formatNumber(value, precision)
  return text.includes('e') ? formatScientific(value, Math.min(precision, decimalPlaces + 1)) : text
}

export function formatDraggedCoordinate(value: number): string {
  return formatNumber(value, textboxRounding.draggedCoordinates.significantDigits)
}
