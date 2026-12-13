/* Export presets contain output dimensions and typography, independent of wizard scale and Canvas appearance. */
import { decorationSizePercent, defaultAsymptoteAxes, type AsymptoteSettings } from '../presentation/asymptote'
import { validateAsymptoteSettings } from '../presentation/asymptote-validation'
import { convertSize, sizeUnits, type ExportSize } from '../presentation/asymptote-units'
import { diagramBounds, frameCenter } from '../presentation/asymptote-layout'
import { validatePresetLibrary } from './preset-library'

export type ImageSize = Omit<ExportSize, 'unit'> & { unit: Exclude<ExportSize['unit'], '%'> }
export type AsymptoteStyle = Omit<AsymptoteSettings,
  'unitSizeCm' | 'appearance' | 'presetId' | 'layout' | 'clipBounds' | 'labelSizes' | 'stylePresetId' | 'symbolic'>
export interface AsymptoteDefaults {
  width: ImageSize
  height: ImageSize
  style: AsymptoteStyle
}
const decorationDefaults = {
  arrowSizePercent: decorationSizePercent.default, angleSizePercent: decorationSizePercent.default, markerSizePercent: decorationSizePercent.default,
}
export function defaultAsymptoteDefaults(): AsymptoteDefaults {
  return { width: { value: 14, unit: 'cm' }, height: { value: 10, unit: 'cm' },
    style: { ...decorationDefaults, axes: { ...defaultAsymptoteAxes(), fontSizePt: 8 }, fontSizePt: 8,
      automatic: false, labelOutline: true, hideShading: false, pointScale: 1, strokeScale: 1 } }
}
export function createAsymptoteSettings(defaults: AsymptoteDefaults): AsymptoteSettings {
  return { ...structuredClone(defaults.style), unitSizeCm: 1, labelSizes: {} }
}
export const imageSizeCm = (size: ImageSize): number => convertSize(size, 'cm', 1).value
function validateImageSize(value: unknown): ImageSize | undefined {
  if (!value || typeof value !== 'object') return
  const size = value as ImageSize
  if (!Number.isFinite(size.value) || size.value < 1e-6 || size.value > 1e6 || String(size.unit) === '%' ||
    !sizeUnits.includes(size.unit) || imageSizeCm(size) < 1e-6 || imageSizeCm(size) > 10000) return
  return { value: size.value, unit: size.unit }
}
export function validateAsymptoteDefaults(value: unknown): AsymptoteDefaults | undefined {
  if (!value || typeof value !== 'object') return
  const input = value as AsymptoteDefaults & { sizing?: string; sizeCm?: number }
  const style = validateAsymptoteSettings({ ...decorationDefaults, ...input.style, unitSizeCm: 1, labelSizes: {},
    layout: undefined, clipBounds: undefined, appearance: undefined, presetId: undefined, stylePresetId: undefined, symbolic: undefined })
  if (!style) return
  let { width, height } = input
  if (width === undefined && height === undefined && input.sizing !== undefined) {
    if (!['fit', 'unit', 'width', 'height'].includes(input.sizing) || !Number.isFinite(input.sizeCm) || input.sizeCm! < 1e-6 || input.sizeCm! > 10000) return
    // A saved unitsize has no document-independent width or height; retain the standard frame.
    const widthCm = input.sizing === 'width' ? input.sizeCm! : input.sizing === 'height' ? input.sizeCm! * 1.4 : 14
    width = { value: widthCm, unit: 'cm' }; height = { value: widthCm / 1.4, unit: 'cm' }
  }
  const validWidth = validateImageSize(width), validHeight = validateImageSize(height)
  if (!validWidth || !validHeight) return
  const { layout: _layout, clipBounds: _bounds, labelSizes: _labels, unitSizeCm: _unit, appearance: _appearance,
    presetId: _canvasPreset, stylePresetId: _preset, symbolic: _symbolic, ...rest } = style
  return { width: validWidth, height: validHeight, style: rest }
}

export interface AsymptotePreset { id: string; name: string; defaults: AsymptoteDefaults }
export interface ListedAsymptotePreset extends AsymptotePreset { builtin: boolean }

export function listAsymptotePresets(custom: readonly AsymptotePreset[]): ListedAsymptotePreset[] {
  return [{ id: 'builtin:Default', name: 'Default', defaults: defaultAsymptoteDefaults(), builtin: true },
    ...custom.map(preset => ({ ...preset, builtin: false }))]
}

export function sameAsymptoteDefaults(first: AsymptoteDefaults, second: AsymptoteDefaults): boolean {
  const canonical = (value: unknown): string => value && typeof value === 'object' ?
    JSON.stringify(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => [key, canonical(v)])) : JSON.stringify(value)
  return canonical(validateAsymptoteDefaults(first)) === canonical(validateAsymptoteDefaults(second))
}

export function validateAsymptotePresets(value: unknown): AsymptotePreset[] | undefined {
  return validatePresetLibrary(value, listAsymptotePresets([]), entry => {
    const defaults = validateAsymptoteDefaults(entry.defaults)
    return defaults ? { defaults } : undefined
  })
}

export function applyDefaultSizing(settings: AsymptoteSettings, defaults: AsymptoteDefaults): void {
  const width = imageSizeCm(defaults.width), height = imageSizeCm(defaults.height)
  if (settings.layout) {
    const center = frameCenter(settings.layout.frame)
    settings.layout.frame = { left: center.x - width / 2, right: center.x + width / 2,
      bottom: center.y - height / 2, top: center.y + height / 2 }
    settings.clipBounds = diagramBounds(settings)
  } else if (settings.clipBounds) {
    const center = frameCenter(settings.clipBounds), x = width / settings.unitSizeCm / 2, y = height / settings.unitSizeCm / 2
    settings.clipBounds = { left: center.x - x, right: center.x + x, bottom: center.y - y, top: center.y + y }
  }
}
