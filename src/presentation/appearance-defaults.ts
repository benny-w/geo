/* Project appearance defaults shared by settings, saving, and presentation. */
import type { LineExtent, PointStyle } from './attributes'

export const curveWidthRange = { min: 0.25, max: 16 } as const

export interface AppearanceSettings {
  lineExtent: LineExtent['mode']
  pointColor: string; curveColor: string; conicColor: string
  pointStyle: PointStyle; pointSize: number; thickness: number
  fill: boolean; fillConics: boolean; opacity: number
  pointLabels: boolean; curveLabels: boolean; angleLabels: boolean; distanceLabels: boolean
  labelSize: number; labelOutline: boolean
}
const classic: AppearanceSettings = {
  lineExtent: 'screen', pointColor: '#333333', curveColor: '#333333', conicColor: '#333333',
  pointStyle: 'dot', pointSize: 8, thickness: 2, fill: false, fillConics: false, opacity: 0.2,
  pointLabels: true, curveLabels: false, angleLabels: true, distanceLabels: true,
  labelSize: 14, labelOutline: true,
}
export const appearancePresets: Record<string, AppearanceSettings> = {
  Classic: classic,
  'Geogebra preset': { ...classic, pointColor: '#4d4dff', curveColor: '#c3673b', conicColor: '#4d4d4d', pointSize: 10, thickness: 2.3, fill: true, opacity: 0.1, fillConics: false, labelSize: 16, labelOutline: true },
  Olympiad: { ...classic, pointColor: '#111111', curveColor: '#00aeb3', conicColor: '#8475ff', thickness: 1.7, pointSize: 7, fill: true, fillConics: true, opacity: 0.08, labelSize: 18 },
  Sketch: { ...classic, pointColor: '#666666', curveColor: '#999999', conicColor: '#999999', pointStyle: 'ring', pointSize: 6, thickness: 1.25, labelSize: 13, labelOutline: true },
  Color: { ...classic, pointColor: '#183b56', curveColor: '#167d9a', conicColor: '#8055ad', fill: true, fillConics: true, opacity: 0.12 },
}

export function validateAppearance(value: unknown): AppearanceSettings | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const input = value as Record<string, unknown>
  const next = { ...classic }
  // Styles saved before separate conic shading used the general fill setting.
  if (!Object.hasOwn(input, 'fillConics') && typeof input.fill === 'boolean') next.fillConics = input.fill
  if (Object.hasOwn(input, 'measurementLabels')) {
    if (typeof input.measurementLabels !== 'boolean') return
    next.angleLabels = next.distanceLabels = input.measurementLabels
  }
  const target = next as unknown as Record<string, unknown>
  for (const [key, fallback] of Object.entries(next)) {
    const item = Object.hasOwn(input, key) ? input[key] : fallback
    if (typeof item !== typeof fallback || typeof item === 'number' && !Number.isFinite(item)) return
    target[key] = item
  }
  if (![next.pointColor, next.curveColor, next.conicColor].every(color => /^#[0-9a-f]{6}$/i.test(color)) ||
    !['screen', 'outermost'].includes(next.lineExtent) || !['dot', 'ring', 'adaptive'].includes(next.pointStyle) || next.pointSize < 2 || next.pointSize > 40 ||
    next.thickness < curveWidthRange.min || next.thickness > curveWidthRange.max || next.opacity < 0 || next.opacity > 1 ||
    next.labelSize < 8 || next.labelSize > 36) return
  return next
}
