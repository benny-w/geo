/* Browser defaults contain style and one independent sizing choice, never a crop position. */
import { defaultAsymptoteAxes, type AsymptoteSettings } from '../presentation/asymptote'
import { validateAsymptoteSettings } from '../presentation/asymptote-validation'
import { appearancePresets } from '../presentation/appearance-defaults'

export interface AsymptoteDefaults {
  sizing: 'fit' | 'unit' | 'width' | 'height'
  sizeCm: number
  style: AsymptoteSettings
}
export function defaultAsymptoteDefaults(): AsymptoteDefaults {
  return { sizing: 'fit', sizeCm: 1, style: { axes: { ...defaultAsymptoteAxes(), fontSizePt: 8 }, unitSizeCm: 1, fontSizePt: 8,
    presetId: 'builtin:Sketch', appearance: { ...appearancePresets.Sketch },
    labelSizes: {}, automatic: false, labelOutline: true, hideShading: false, pointScale: 1, strokeScale: 1 } }
}
export function validateAsymptoteDefaults(value: unknown): AsymptoteDefaults | undefined {
  if (!value || typeof value !== 'object') return
  const input = value as AsymptoteDefaults
  const style = validateAsymptoteSettings(input.style)
  if (!style || !['fit', 'unit', 'width', 'height'].includes(input.sizing) ||
    !Number.isFinite(input.sizeCm) || input.sizeCm < 1e-6 || input.sizeCm > 10000) return
  const { layout: _layout, clipBounds: _bounds, labelSizes: _labels, stylePresetId: _preset, ...rest } = style
  return { sizing: input.sizing, sizeCm: input.sizeCm, style: { ...rest, labelSizes: {} } }
}

export interface AsymptotePreset { id: string; name: string; defaults: AsymptoteDefaults }
export interface ListedAsymptotePreset extends AsymptotePreset { builtin: boolean }

export function listAsymptotePresets(custom: readonly AsymptotePreset[]): ListedAsymptotePreset[] {
  return [{ id: 'builtin:Default', name: 'Default', defaults: defaultAsymptoteDefaults(), builtin: true },
    ...custom.map(preset => ({ ...preset, builtin: false }))]
}

export function sameAsymptoteDefaults(first: AsymptoteDefaults, second: AsymptoteDefaults): boolean {
  // Compare validated data independent of property insertion order and session state.
  const canonical = (value: unknown): string => value && typeof value === 'object' ?
    JSON.stringify(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => [key, canonical(v)])) : JSON.stringify(value)
  return canonical(validateAsymptoteDefaults(first)) === canonical(validateAsymptoteDefaults(second))
}

export function validateAsymptotePresets(value: unknown): AsymptotePreset[] | undefined {
  if (!Array.isArray(value) || value.length > 100) return
  const ids = new Set(['builtin:Default']), names = new Set(['default'])
  const result: AsymptotePreset[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id.startsWith('custom:') ||
      entry.id.length > 128 || typeof entry.name !== 'string') return
    const name = entry.name.trim(), defaults = validateAsymptoteDefaults(entry.defaults)
    if (!name || name.length > 80 || names.has(name.toLowerCase()) || ids.has(entry.id) || !defaults?.style.appearance) return
    ids.add(entry.id); names.add(name.toLowerCase())
    result.push({ id: entry.id, name, defaults })
  }
  return result
}

export function applyDefaultSizing(settings: AsymptoteSettings, defaults: AsymptoteDefaults): void {
  if (defaults.sizing === 'fit' && !settings.layout) return
  const bounds = settings.clipBounds
  if (!bounds) return
  const width = bounds.right - bounds.left, height = bounds.top - bounds.bottom
  settings.unitSizeCm = defaults.sizing === 'fit' ? Math.min(14 / width, 10 / height) :
    defaults.sizing === 'unit' ? defaults.sizeCm : defaults.sizeCm / (defaults.sizing === 'width' ? width : height)
  if (!settings.layout) return
  const frame = settings.layout.frame, x = (frame.left + frame.right) / 2, y = (frame.bottom + frame.top) / 2
  settings.layout.frame = { left: x - width * settings.unitSizeCm / 2, right: x + width * settings.unitSizeCm / 2,
    bottom: y - height * settings.unitSizeCm / 2, top: y + height * settings.unitSizeCm / 2 }
}
