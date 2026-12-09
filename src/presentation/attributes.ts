/* Canvas presentation state; kept separate from mathematical values and source. */
import type { CurveParameter, Point } from '../geometry/types'

export interface LabelPlacement {
  offset: Point // Text origin relative to its attachment, in CSS pixels at a 14px font.
  parameter?: CurveParameter // Fixed attachment on a curve's construction frame.
}

export interface LineExtent {
  mode: 'screen' | 'points' | 'outermost'
  arrows?: boolean // Outermost endpoints show arrows unless false.
  startExtension?: number // Outward distance in world units.
  endExtension?: number
  from?: string // name:<variable> or row:<anonymous point row>.
  to?: string
}

export type PointStyle = 'dot' | 'ring' | 'adaptive'
export type MarkerStyle = 'none' | 'ticks' | 'slashes' | 'crosses' | 'arcs'

export interface ObjectAttributes {
  inversionFullCircles?: boolean // Draw images of segments/rays on their entire supporting circles.
  pointStyle?: PointStyle
  markerStyle?: MarkerStyle // Equality marks on segments and angles; arcs apply only to angles.
  markerCount?: number // One to four marks.
  markerSize?: number // CSS-pixel tick length; arcs scale their radius and spacing from this size.
  hidden: boolean
  color: string
  fillColor?: string // 'none' disables fills; 'boundary' (or legacy undefined) follows the object's color.
  thickness: number
  size: number // Diameter in CSS pixels.
  opacity: number // Region and angle fill opacity, from 0 to 1.
  labelVisible: boolean
  label?: string // Undefined uses the automatic label; empty angle/distance captions show only the value.
  labelPlacements?: Readonly<Record<string, LabelPlacement>> // Polygon outputs use separate keys.
  labelPosition?: 'automatic' | 'fixed' // Retained for workspace compatibility; automatic positioning is disabled.
  lineLabelPosition?: 'screen' | 'parameter' // Infinite line labels follow the screen edge until dragged.
  lineExtent?: LineExtent // Undefined renders an infinite line across the screen.
  decimalPlaces?: number // Angle/distance decimal places, from 0 to 15; undefined keeps the default.
  angleDisplay?: 'smaller' | 'directional' // Undefined uses the smaller angle on the canvas.
  lineStyle?: 'solid' | 'dotted' | 'dashed'
  fillStyle?: 'none' | 'solid' | 'striped' | 'dotted' | 'crosshatched' // 'none' is accepted only for older workspaces.
}

export const attributeKeys = Object.keys({
  hidden: true, color: true, fillColor: true, thickness: true, size: true, opacity: true, labelVisible: true,
  pointStyle: true, markerStyle: true, markerCount: true, markerSize: true, lineStyle: true, fillStyle: true,
  label: true, labelPlacements: true, labelPosition: true, lineLabelPosition: true, lineExtent: true,
  angleDisplay: true, decimalPlaces: true, inversionFullCircles: true,
} satisfies Record<keyof ObjectAttributes, boolean>) as (keyof ObjectAttributes)[]

export const presetAttributeKeys = [
  'color', 'size', 'thickness', 'pointStyle', 'opacity', 'fillColor', 'fillStyle', 'lineStyle', 'labelVisible',
] as const satisfies readonly (keyof ObjectAttributes)[]

export const colors = [
  { name: 'Teal', value: '#167d9a' },
  { name: 'Blue', value: '#3565b0' },
  { name: 'Purple', value: '#8055ad' },
  { name: 'Red', value: '#c74440' },
  { name: 'Orange', value: '#bc701b' },
  { name: 'Green', value: '#38834a' },
  { name: 'Black', value: '#333333' },
] as const

export const defaultAttributes: Readonly<ObjectAttributes> = {
  hidden: false, color: colors[6].value, fillColor: 'none', thickness: 2, size: 8, opacity: 0.2, fillStyle: 'solid', labelVisible: true,
}

export const defaultTraceAttributes: Readonly<ObjectAttributes> = {
  hidden: false, color: '#666666', fillColor: 'none', thickness: 1, size: 3, opacity: 0.2,
  fillStyle: 'solid', lineStyle: 'solid', pointStyle: 'dot', labelVisible: false,
}

export const defaultAngleAttributes: Readonly<ObjectAttributes> = { ...defaultAttributes, fillColor: 'boundary' }

// Round caps give dots the stroke's diameter; leave one CSS pixel between them.
export function lineDash(attributes: ObjectAttributes): number[] {
  return attributes.lineStyle === 'dashed' ? [8, 6] : attributes.lineStyle === 'dotted' ? [0, 1 + attributes.thickness] : []
}

// Replace visual styling while retaining identity, visibility, and geometric display choices.
export function restyleAttributes(current: ObjectAttributes, style: ObjectAttributes): ObjectAttributes {
  return { ...current, color: style.color, size: style.size, thickness: style.thickness,
    pointStyle: style.pointStyle, opacity: style.opacity, fillColor: style.fillColor,
    fillStyle: style.fillStyle, lineStyle: style.lineStyle ?? 'solid', labelVisible: style.labelVisible }
}

export function hasFill(attributes: ObjectAttributes = defaultAttributes): boolean {
  return attributes.fillColor !== 'none' && attributes.fillStyle !== 'none' && attributes.opacity > 0
}

export function regionColor(attributes: ObjectAttributes): string {
  return attributes.fillColor && attributes.fillColor !== 'none' && attributes.fillColor !== 'boundary' ? attributes.fillColor : attributes.color
}

export function selectionColor(color: string): string {
  return `${color}40`
}

export function lineLabelPosition(attributes: ObjectAttributes, key = ''): 'screen' | 'parameter' {
  // Existing dragged line labels already have a saved construction parameter.
  return attributes.lineLabelPosition ?? (attributes.labelPlacements?.[key]?.parameter?.kind === 'line' ? 'parameter' : 'screen')
}
