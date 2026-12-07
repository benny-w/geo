/* Browser defaults contain style and one independent sizing choice, never a crop position. */
import { defaultAsymptoteAxes, type AsymptoteSettings } from '../presentation/asymptote'
import { validateAsymptoteSettings } from '../presentation/asymptote-validation'

export interface AsymptoteDefaults {
  sizing: 'fit' | 'unit' | 'width' | 'height'
  sizeCm: number
  style: AsymptoteSettings
}
export function defaultAsymptoteDefaults(): AsymptoteDefaults {
  return { sizing: 'fit', sizeCm: 1, style: { axes: defaultAsymptoteAxes(), unitSizeCm: 1, fontSizePt: 10.5,
    labelSizes: {}, automatic: false, labelOutline: true, hideShading: false, pointScale: 1, strokeScale: 1 } }
}
export function validateAsymptoteDefaults(value: unknown): AsymptoteDefaults | undefined {
  if (!value || typeof value !== 'object') return
  const input = value as AsymptoteDefaults
  const style = validateAsymptoteSettings(input.style)
  if (!style || !['fit', 'unit', 'width', 'height'].includes(input.sizing) ||
    !Number.isFinite(input.sizeCm) || input.sizeCm < 1e-6 || input.sizeCm > 10000) return
  const { layout: _layout, clipBounds: _bounds, labelSizes: _labels, ...rest } = style
  return { sizing: input.sizing, sizeCm: input.sizeCm, style: { ...rest, labelSizes: {} } }
}

export function applyDefaultSizing(settings: AsymptoteSettings, defaults: AsymptoteDefaults): void {
  if (!settings.layout || defaults.sizing === 'fit') return
  const bounds = settings.clipBounds
  if (!bounds) return
  const width = bounds.right - bounds.left, height = bounds.top - bounds.bottom
  settings.unitSizeCm = defaults.sizing === 'unit' ? defaults.sizeCm : defaults.sizeCm / (defaults.sizing === 'width' ? width : height)
  const frame = settings.layout.frame, x = (frame.left + frame.right) / 2, y = (frame.bottom + frame.top) / 2
  settings.layout.frame = { left: x - width * settings.unitSizeCm / 2, right: x + width * settings.unitSizeCm / 2,
    bottom: y - height * settings.unitSizeCm / 2, top: y + height * settings.unitSizeCm / 2 }
}
