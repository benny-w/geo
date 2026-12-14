/* Turns symbolic construction values into paths consumed by the shared exporter. */
import { clipLine, restrictedBounds } from '../../geometry/lines'
import { parameterizeEquation } from '../../geometry/parameterization'
import type { Geometry } from '../../geometry/types'
import type { ProgramResult } from '../../language/types'
import { hasFill, type ObjectAttributes } from '../../presentation/attributes'
import { decorationPixels, decorationReferencePx } from '../../presentation/asymptote'
import { pointsOnLine } from '../../presentation/line-extent'
import { toWorld, type View } from '../view'
import type { LabelLayout } from '../rendering/labels'
import { extendedLineGeometry } from '../rendering/line-arrows'
import { angleRadiusScale, arcMarkerSpacing, markerLength, markerPaths, tickMarkerSpacing } from '../rendering/markers'
import type { DiagramObject } from '../rendering/renderer'
import { nativePath } from './paths'
import type { compileSymbolic } from './symbolic'
import { array, call, coordinate, real } from './symbolic-values'
import { asyString, texLabel } from './text'

export type SymbolicObject = DiagramObject & { sourceEquation?: Geometry }
export interface ClipNames { min: string; max: string }

export function symbolicDrawing(compiler: ReturnType<typeof compileSymbolic>, result: ProgramResult, view: View,
  clip: ClipNames, unique: (name: string) => string, definitions: string[]) {
  const helpers = new Map<string, string>()
  const lookup = (object: SymbolicObject) => compiler.geometry(object.row, object.name, object.labelKey, object.sourceEquation ?? object.equation)
  const findHelper = (base: string, source: (name: string) => string) => {
    if (helpers.has(base)) return helpers.get(base)!
    const name = unique(base)
    helpers.set(base, name)
    definitions.push(source(name))
    return name
  }
  const remember = (type: string, name: string, expression: string) => {
    const reference = unique(name)
    definitions.push(`${type} ${reference} = ${expression};`)
    return reference
  }
  const labelAnchor = (object: SymbolicObject, layout: LabelLayout) => {
    const value = lookup(object), parameter = layout.placement?.parameter
    if (!value) return
    const ref = value.expression
    if (value.kind === 'angle') return `${ref}.vertex`
    if (value.kind === 'point') return ref
    if ((value.kind === 'line' || value.kind === 'conic') && parameter &&
      (!('image' in object.equation) || !object.equation.image)) {
      return call(compiler.require('geoPointAt'), ref, real(parameter.value), ...('branch' in parameter ? [real(parameter.branch)] : []))
    }
    if (value.kind === 'region' && object.equation.kind === 'region' && object.equation.points.length) {
      const anchor = toWorld(layout.anchor, view)
      const first = object.equation.points[0]
      return `(${ref}[0] + ${coordinate({ x: anchor.x - first.x, y: anchor.y - first.y })})`
    }
  }
  function region(object: SymbolicObject) {
    const value = lookup(object)
    if (value?.kind !== 'region' || object.equation.kind !== 'region') return
    return `${object.equation.points.map((_, index) => `${value.expression}[${index}]`).join('--')}--cycle`
  }

  function linePath(object: SymbolicObject, ref: string, attributes: ObjectAttributes) {
    const geometry = object.equation, source = object.sourceEquation ?? geometry
    if (geometry.kind !== 'line' || source.kind !== 'line' || geometry.image) return
    const curveFrame = object.parameterization ?? parameterizeEquation(source)
    if (curveFrame.kind !== 'line') return
    const { direction } = curveFrame
    const reversed = direction.y * geometry.line.a < direction.x * geometry.line.b
    let displayed = ref
    const style = attributes.lineExtent
    if (!source.inequality && geometry.inequality) {
      if (!style || style.mode === 'screen') return
      const onLine = pointsOnLine(result, source)
      const endpoints = style.mode === 'points' ? [style.from, style.to].map(id => onLine.find(point => point.reference === id)) : onLine
      if (endpoints.length < 2 || endpoints.some(point => !point)) return
      const points = endpoints.map(endpoint => {
        const reference = endpoint!.reference
        const graph = result.graphs.find(graph => graph.equation.kind === 'point' && (graph.name ? `name:${graph.name}` : `row:${graph.row}`) === reference)
        return graph && compiler.geometry(graph.row, graph.name)?.expression || coordinate(endpoint!.point)
      })
      const extent = findHelper('lineExtent', name => `${compiler.require('GeoCurve')} ${name}(GeoCurve line, pair[] points, real before, real after) {
  pair direction = unit(line.direction);
  real[] positions = new real[points.length];
  for (int i = 0; i < points.length; ++i) positions[i] = dot(points[i]-line.origin, direction);
  real first = min(positions)-before, last = max(positions)+after;
  return ${compiler.require('geoLine')}(line.origin+first*direction, (last-first)*direction, 1);
}`)
      const start = style.mode === 'outermost' ? style.startExtension ?? 14 / view.scale : 0
      const end = style.mode === 'outermost' ? style.endExtension ?? 14 / view.scale : 0
      displayed = remember(compiler.require('GeoCurve'), `${object.name ?? 'line'}Extent`,
        call(extent, ref, array('pair', points), real(reversed ? end : start), real(reversed ? start : end)))
    }
    const line = call(compiler.require('geoLinePath'), displayed, clip.min, clip.max)
    const name = remember('path', `${object.name ?? 'line'}Path`, reversed ? `reverse(${line})` : line)
    const bounds = { left: -Infinity, right: Infinity, bottom: -Infinity, top: Infinity }
    const extended = extendedLineGeometry(geometry, view, attributes)
    const range = extended.kind === 'line' ? extended.inequality : undefined
    const markers = markerPaths(geometry, view, attributes)
    const ends = range && Number.isFinite(range.min) && Number.isFinite(range.max) && clipLine(geometry.line, restrictedBounds(bounds, range))
    if (!ends || !markers.length) return { stroke: name, when: `size(${name}) > 0`, markers: [] }
    if (reversed) ends.reverse()
    const rotation = `rotate((angle(${displayed}.direction)-${real(Math.atan2(direction.y, direction.x))}) * 180/pi)`
    const arrows = style?.mode === 'outermost' && style.arrows !== false
    const decorations = markers.map((path, index) => {
      const fraction = arrows ? Number(Boolean(index) !== reversed) : 0.5
      const origin = { x: ends[0].x + fraction * (ends[1].x - ends[0].x), y: ends[0].y + fraction * (ends[1].y - ends[0].y) }
      const anchor = `${displayed}.origin${fraction ? ` + ${real(fraction)}*${displayed}.direction` : ''}`
      const local = nativePath(path, p => coordinate({ x: p.x - origin.x, y: p.y - origin.y }))
      return `shift(${anchor})*${rotation}*(${local})`
    })
    return { stroke: name, when: `size(${name}) > 0`, markers: decorations }
  }

  function displaySweep(ref: string, directed: boolean, directional: boolean) {
    if (!directional) return `${ref}.sweep`
    const period = directed ? 'pi' : 'twopi'
    return `(${ref}.sweep - ${period}*floor(${ref}.sweep/${period}))`
  }
  function angleCaption(object: SymbolicObject) {
    if (object.equation.kind !== 'angle') return
    const value = lookup(object)
    if (value?.kind !== 'angle') return
    const attributes = object.attributes
    const sweep = displaySweep(value.expression, !!object.equation.directed, attributes?.angleDisplay === 'directional')
    const prefix = attributes?.label ? `${attributes.label} = ` : ''
    return `${asyString(texLabel(prefix).slice(0, -1))}+format("%.${attributes?.decimalPlaces ?? 0}f", abs(${sweep})*180/pi, locale="C")+${asyString(texLabel('°').slice(1))}`
  }

  function anglePaths(object: SymbolicObject, ref: string, attributes: ObjectAttributes) {
    if (object.equation.kind !== 'angle') return
    const { directed } = object.equation
    const type = compiler.require('GeoAngle'), name = object.name ?? 'angle'
    const directional = attributes.angleDisplay === 'directional'
    const sweep = directional ? remember('real', `${name}Sweep`, displaySweep(ref, !!directed, true)) : displaySweep(ref, !!directed, false)
    const style = attributes.markerStyle ?? 'none', count = attributes.markerCount ?? 1
    const dimensions = view.decorations
    const size = markerLength(attributes, dimensions)
    const baseRadius = `(${decorationReferencePx.angle} + 20*max(0, 1-abs(${sweep})/(pi/2))^2)`
    const dimension = (kind: 'arrow' | 'angle', base: string) => {
      const pixels = real(decorationPixels(dimensions, kind, 1) / view.scale)
      return dimensions?.[kind] && dimensions[kind].unit !== '%' ? pixels : `${pixels}*${base}`
    }
    const radius = remember('real', `${name}Radius`, dimension('angle', `${real(angleRadiusScale(attributes))}*${baseRadius}`))
    const marker = findHelper('anglePath', name => `path ${name}(${type} a, real sweep, real radius, bool square) {
  pair first = expi(a.start), last = expi(a.start+sweep);
  if (sweep == 0) return circle(a.vertex+radius*first, ${real(1 / view.scale)});
  if (square && abs(abs(sweep)-pi/2) < 1e-10) {
    first *= radius/sqrt(2); last *= radius/sqrt(2);
    return shift(a.vertex)*(first--(first+last)--last);
  }
  return arc(a.vertex, radius, a.start*180/pi, (a.start+sweep)*180/pi);
}`)
    const stroke = remember('path', `${name}Path`, call(marker, ref, sweep, radius, String(style === 'none')))
    const markers: string[] = []
    if (directed || directional) {
      const arrow = findHelper('angleArrow', name => `path[] ${name}(${type} a, real sweep, real radius, real depth) {
  if (sweep == 0 || abs(abs(sweep)-pi/2) < 1e-10) return new path[];
  pair radial = expi(a.start+sweep);
  pair tip = a.vertex+radius*radial;
  pair tail = tip-depth*I*radial, wing = depth/2*radial;
  return new path[] {tail+wing--tip--tail-wing};
}`)
      const depth = dimension('arrow', `${real(angleRadiusScale(attributes))}*${baseRadius}*min(0.22,(${sweep})/2)`)
      markers.push(call(arrow, ref, sweep, radius, depth))
    }
    if (style === 'arcs') {
      const spacing = arcMarkerSpacing(attributes, dimensions) / view.scale
      for (let i = 1; i < count; i++) {
        markers.push(`(${sweep} == 0 ? new path[] : new path[] {${call(marker, ref, sweep, `${radius}+${real(i * spacing)}`, 'false')}})`)
      }
    } else if (style !== 'none') {
      const spacing = tickMarkerSpacing(attributes, dimensions) / view.scale
      const ticks = findHelper('angleTicks', name => `path[] ${name}(${type} a, real sweep, real radius, int count, real size, real spacing, real[] slants) {
  path[] paths;
  if (sweep == 0) return paths;
  real step = min(spacing/radius, abs(sweep)/(count+1));
  for (int i = 0; i < count; ++i) {
    pair radial = expi(a.start+sweep/2+(i-(count-1)/2.0)*step);
    pair center = a.vertex+radius*radial;
    for (real slant : slants) {
      pair offset = (1+slant*I)*radial*size/(2*length((1,slant)));
      paths.push(center-offset--center+offset);
    }
  }
  return paths;
}`)
      markers.push(call(ticks, ref, sweep, radius, String(count), real(size / view.scale), real(spacing),
        array('real', (style === 'crosses' ? [1, -1] : [style === 'slashes' ? 0.65 : 0]).map(real))))
    }
    const fill = hasFill(attributes) ? remember('path[]', `${name}Fill`,
      `${sweep} == 0 ? new path[] : new path[] {${stroke}--${ref}.vertex--cycle}`) : undefined
    return { stroke, markers, fill }
  }
  function conicPaths(object: SymbolicObject, ref: string, attributes: ObjectAttributes, circle = false) {
    if (object.equation.kind !== 'conic') return
    const name = object.name ?? 'conic'
    if (circle && !object.equation.image) {
      const stroke = remember('path', `${name}Path`, `circle(${ref}.center, ${ref}.rx == 0 ? ${real(1 / view.scale)} : ${ref}.rx)`)
      const fill = hasFill(attributes) ? remember('path[]', `${name}Fill`, `${ref}.rx > 0 ? new path[] {${stroke}} : new path[]`) : undefined
      return { stroke, fill, markers: [] }
    }
    const fullCircle = attributes.inversionFullCircles && object.equation.image?.source.kind === 'line' &&
      !!object.equation.image.source.inequality
    const stroke = remember('path[]', `${name}Path`, call(compiler.require('geoCurvePaths'), ref, clip.min, clip.max,
      real(1 / view.scale), ...(fullCircle ? ['fullImage=true'] : [])))
    const fill = hasFill(attributes) && !object.equation.arc ?
      remember('path[]', `${name}Fill`, call(compiler.require('geoCurveFills'), ref, clip.min, clip.max)) : undefined
    return { stroke, fill, markers: [] }
  }
  return {
    point(object: SymbolicObject) {
      const value = lookup(object)
      return value?.kind === 'point' ? value.expression : undefined
    },
    region, labelAnchor, angleCaption,
    paths(object: SymbolicObject, attributes: ObjectAttributes): { stroke: string; markers: string[]; fill?: string; when?: string } | undefined {
      const value = lookup(object)
      if (!value) return
      if (value.kind === 'line' && object.equation.kind === 'line' && object.equation.image &&
        (!object.sourceEquation || object.equation === object.sourceEquation)) {
        return { stroke: call(compiler.require('geoCurvePaths'), value.expression, clip.min, clip.max), markers: [] }
      }
      if (value.kind === 'line') return linePath(object, value.expression, attributes)
      if (value.kind === 'conic') return conicPaths(object, value.expression, attributes, value.circle)
      if (value.kind === 'angle') return anglePaths(object, value.expression, attributes)
    },
  }
}
