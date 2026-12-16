/* Validate optional export preferences without allowing damaged preferences to break a drawing. */
import { decorationKinds, defaultAsymptoteAxes, type AsymptoteSettings } from './asymptote'
import { validateAppearance } from './appearance-defaults'
import { sizeUnits } from './asymptote-units'

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const range = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const point = (value: unknown) => record(value) && range(value.x, -1e12, 1e12) && range(value.y, -1e12, 1e12)
const bounds = (value: unknown) => record(value) && ['left', 'right', 'bottom', 'top'].every(key => range(value[key], -1e12, 1e12)) &&
  Number(value.left) < Number(value.right) && Number(value.bottom) < Number(value.top)

export function validateAsymptoteSettings(value: unknown): AsymptoteSettings | undefined {
  if (!record(value) || !range(value.unitSizeCm, 1e-6, 10000) || !range(value.fontSizePt, 1, 144) ||
    typeof value.automatic !== 'boolean' || !record(value.labelSizes) || Object.keys(value.labelSizes).length > 10000 ||
    !Object.values(value.labelSizes).every(v => range(v, 1, 144))) return
  for (const key of ['labelOutline', 'hideShading', 'symbolic', 'aopsCompatible']) if (value[key] !== undefined && typeof value[key] !== 'boolean') return
  for (const key of ['pointScale', 'strokeScale']) if (value[key] !== undefined && !range(value[key], 1e-8, 1e6)) return
  for (const key of ['pointSize', 'strokeWidth', 'arrowSize', 'angleSize', 'markerSize']) {
    const size = value[key]
    if (size !== undefined && (!record(size) || !range(size.value, 1e-6, 1e6) || !sizeUnits.includes(size.unit as never))) return
  }
  for (const key of ['presetId', 'stylePresetId']) {
    if (value[key] !== undefined && (typeof value[key] !== 'string' || value[key].length > 128)) return
  }
  if (value.appearance !== undefined && !validateAppearance(value.appearance)) return
  if (value.clipBounds !== undefined && !bounds(value.clipBounds)) return
  const layout = value.layout
  if (layout !== undefined && (!record(layout) || !bounds(layout.frame) || !point(layout.center) ||
    layout.paperScale !== undefined && !range(layout.paperScale, 1, 500) || layout.paperOffset !== undefined && !point(layout.paperOffset))) return
  const axes = value.axes
  if (axes !== undefined && (!record(axes) || !point(axes.origin) ||
    !['visible', 'grid', 'ticks', 'numbers'].every(key => typeof axes[key] === 'boolean') ||
    !['plain', 'arrows', 'dashed'].includes(String(axes.style)) ||
    !['labelX', 'labelY'].every(key => typeof axes[key] === 'string' && axes[key].length <= 1000) ||
    !range(axes.stepX, 1e-6, 1e6) || !range(axes.stepY, 1e-6, 1e6) || !range(axes.fontSizePt, 1, 144) ||
    axes.scalePercent !== undefined && !range(axes.scalePercent, 0.01, 1e6))) return
  const settings = { ...value as unknown as AsymptoteSettings,
    ...(value.appearance ? { appearance: validateAppearance(value.appearance)! } : {}),
    axes: { ...defaultAsymptoteAxes(), ...axes as object } }
  for (const kind of decorationKinds) {
    const key = `${kind}Size` as const, legacy = `${kind}SizePercent`
    const percent = value[legacy]
    if (settings[key] === undefined && percent !== undefined) {
      if (!range(percent, 1, 1000)) return
      settings[key] = { value: percent, unit: '%' }
    }
    delete (settings as unknown as Record<string, unknown>)[legacy]
  }
  return settings
}
