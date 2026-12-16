/* Export-only appearance; never stored with document attributes or history. */
import type { Bounds } from '../geometry/types'
import type { LabelPlacement } from './attributes'
import type { AsymptoteLayout } from './asymptote-layout'
import { sizeInPixels, type ExportSize } from './asymptote-units'
import type { AppearanceSettings } from './appearance-defaults'

export const decorationKinds = ['arrow', 'angle', 'marker'] as const
type DecorationKind = typeof decorationKinds[number]
export const decorationReferencePx = { arrow: 5 / 0.75, angle: 14, marker: 10 }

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

export interface AsymptoteSettings {
  layout?: AsymptoteLayout
  presetId?: string // Copied Canvas appearance.
  stylePresetId?: string // Selected Asymptote preset; cleared after export overrides.
  pointSize?: ExportSize
  strokeWidth?: ExportSize
  arrowSize?: ExportSize
  angleSize?: ExportSize
  markerSize?: ExportSize
  axes?: AsymptoteAxes
  unitSizeCm: number
  fontSizePt: number
  labelSizes: Record<string, number>
  automatic: boolean
  labelOutline?: boolean
  hideShading?: boolean
  symbolic?: boolean
  aopsCompatible?: boolean
  clipBounds?: Bounds
  appearance?: AppearanceSettings
  pointScale?: number
  strokeScale?: number
}

export interface ExportDecorations extends Partial<Record<DecorationKind, ExportSize>> {
  pixelsPerAppPixel: number
}

export function exportDecorations(settings: AsymptoteSettings, scale: number): ExportDecorations {
  return { arrow: settings.arrowSize, angle: settings.angleSize, marker: settings.markerSize,
    pixelsPerAppPixel: exportPixelScale(settings, scale) }
}

export function decorationPixels(dimensions: ExportDecorations | undefined, kind: DecorationKind, defaultPixels: number): number {
  const size = dimensions?.[kind]
  return (size ? sizeInPixels(size, defaultPixels) : defaultPixels) * (dimensions?.pixelsPerAppPixel ?? 1)
}

export function axisArrowSizeBp(settings: AsymptoteSettings): number {
  return (settings.arrowSize ? sizeInPixels(settings.arrowSize, decorationReferencePx.arrow) : decorationReferencePx.arrow) * 0.75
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
  return { fontSize: settings.fontSizePt * pixelsPerPoint, automatic: settings.automatic, outline: !settings.aopsCompatible && settings.labelOutline !== false, placements,
    sizes: Object.fromEntries(Object.entries(settings.labelSizes).map(([id, size]) => [id, size * pixelsPerPoint])) }
}
