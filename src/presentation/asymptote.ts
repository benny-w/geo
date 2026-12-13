/* Export-only appearance; never stored with document attributes or history. */
import type { Bounds } from '../geometry/types'
import type { LabelPlacement } from './attributes'
import type { AsymptoteLayout } from './asymptote-layout'
import type { ExportSize } from './asymptote-units'
import type { AppearanceSettings } from './appearance-defaults'

export const decorationKinds = ['arrow', 'angle', 'marker'] as const
export type DecorationSizeField = `${typeof decorationKinds[number]}SizePercent`
export const decorationSizePercent = { min: 1, max: 1000, default: 100 }

export interface AsymptoteAxes {
  scalePercent: number
  visible: boolean
  origin: { x: number; y: number }
  grid: boolean
  ticks: boolean
  numbers: boolean
  stepX: number
  stepY: number
  style: 'plain' | 'arrows' | 'dashed'
  labelX: string
  labelY: string
  fontSizePt: number
}

export function defaultAsymptoteAxes(): AsymptoteAxes {
  return { scalePercent: 100, visible: false, origin: { x: 0, y: 0 }, grid: false, ticks: true, numbers: true,
    stepX: 1, stepY: 1, style: 'arrows', labelX: 'x', labelY: 'y', fontSizePt: 10 }
}

export interface AsymptoteSettings extends Partial<Record<DecorationSizeField, number>> {
  layout?: AsymptoteLayout
  presetId?: string // Copied Canvas appearance.
  stylePresetId?: string // Selected Asymptote preset; cleared after export overrides.
  pointSize?: ExportSize
  strokeWidth?: ExportSize
  axes?: AsymptoteAxes
  unitSizeCm: number
  fontSizePt: number
  labelSizes: Record<string, number>
  automatic: boolean
  labelOutline?: boolean
  hideShading?: boolean
  symbolic?: boolean
  clipBounds?: Bounds
  appearance?: AppearanceSettings
  pointScale?: number
  strokeScale?: number
}

export function exportDecorationScales(settings: AsymptoteSettings) {
  const percent = (field: DecorationSizeField) => (settings[field] ?? decorationSizePercent.default) / 100
  return { arrowScale: percent('arrowSizePercent'), angleScale: percent('angleSizePercent'), markerScale: percent('markerSizePercent') }
}

// Object dimensions are CSS pixels (0.75pt), independent of camera zoom or unitsize.
export function exportPixelScale(settings: AsymptoteSettings, scale: number): number {
  return 0.75 * scale / (settings.unitSizeCm * 72 / 2.54)
}

export function initialUnitSize(scale: number): number {
  return Number((scale * (10.5 / 14) * 2.54 / 72).toPrecision(5))
}

export function exportLabelOptions(settings: AsymptoteSettings, scale: number, placements?: Readonly<Record<string, LabelPlacement>>) {
  const pixelsPerPoint = scale / (settings.unitSizeCm * 72 / 2.54)
  return { fontSize: settings.fontSizePt * pixelsPerPoint, automatic: settings.automatic, outline: settings.labelOutline !== false, placements,
    sizes: Object.fromEntries(Object.entries(settings.labelSizes).map(([id, size]) => [id, size * pixelsPerPoint])) }
}
