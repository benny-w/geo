/* Converts project defaults to object-specific presentation attributes. */
import { defaultAttributes, defaultTraceAttributes, type ObjectAttributes } from '../presentation/attributes'
import type { AttributeTarget } from '../presentation/attribute-store'
import type { AppearanceSettings } from '../presentation/appearance-defaults'
import type { LabelDefaults } from './model'

export function appearanceAttributes(settings: AppearanceSettings, target: AttributeTarget, visibility: LabelDefaults[AttributeTarget['kind']] = 'style'): ObjectAttributes {
  if (target.trace) return { ...defaultTraceAttributes }
  const point = target.kind === 'point'
  const styleLabels = point || target.kind === 'slider' ? settings.pointLabels :
    target.kind === 'angle' ? settings.angleLabels : target.kind === 'measurement' ? settings.distanceLabels : settings.curveLabels
  const labels = visibility === 'style' ? styleLabels : visibility === 'show'
  return { ...defaultAttributes,
    ...(target.line ? { lineExtent: { mode: settings.lineExtent } } : {}),
    color: point ? settings.pointColor : target.conic ? settings.conicColor : settings.curveColor,
    pointStyle: point ? settings.pointStyle : undefined,
    size: target.kind === 'slider' ? 14 : settings.pointSize,
    thickness: settings.thickness, opacity: settings.opacity,
    fillColor: (target.conic ? settings.fillConics : settings.fill) || target.kind === 'angle' ? 'boundary' : 'none', labelVisible: labels,
  }
}
