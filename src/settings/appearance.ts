/* Converts project defaults to object-specific presentation attributes. */
import { defaultAttributes, defaultTraceAttributes, type ObjectAttributes } from '../presentation/attributes'
import type { AttributeTarget } from '../presentation/attribute-store'
import type { AppearanceSettings } from '../presentation/appearance-defaults'

export function appearanceAttributes(settings: AppearanceSettings, target: AttributeTarget, measurementLabels = true): ObjectAttributes {
  if (target.trace) return { ...defaultTraceAttributes }
  const point = target.kind === 'point'
  const labels = point || target.kind === 'slider' ? settings.pointLabels :
    target.kind === 'angle' || target.kind === 'measurement' ? settings.measurementLabels && measurementLabels : settings.curveLabels
  return { ...defaultAttributes,
    ...(target.line ? { lineExtent: { mode: settings.lineExtent } } : {}),
    color: point ? settings.pointColor : target.conic ? settings.conicColor : settings.curveColor,
    pointStyle: point ? settings.pointStyle : undefined,
    size: target.kind === 'slider' ? 14 : settings.pointSize,
    thickness: settings.thickness, opacity: settings.opacity,
    fillColor: settings.fill && (!target.conic || settings.fillConics) || target.kind === 'angle' ? 'boundary' : 'none', labelVisible: labels,
  }
}
