/* Export evaluated geometry as editable, idiomatic Asymptote source. */
import type { Bounds, Point } from '../../geometry/types'
import { conicFillPaths } from '../../geometry/conic-fill'
import { defaultAngleAttributes, defaultAttributes, defaultTraceAttributes, hasFill, lineDash, regionColor, restyleAttributes, type LabelPlacement, type ObjectAttributes } from '../../presentation/attributes'
import { axisArrowSizeBp, exportDecorations, exportLabelOptions, exportPixelScale, type AsymptoteSettings } from '../../presentation/asymptote'
import { appearanceAttributes } from '../../settings/appearance'
import { toWorld, visibleBounds, type View } from '../view'
import { labelId, labelLayouts, type LabelLayout, type ScreenLabel } from '../rendering/labels'
import { objectBasePaths, objectPaths } from '../rendering/paths'
import type { DiagramObject } from '../rendering/renderer'
import { sizeInPixels } from '../../presentation/asymptote-units'
import { axisLayout } from './axes'
import { createNames, createPointReferences, number, pair } from './names'
import { analyticConicPaths, nativePath } from './paths'
import { asyString, texAnglePrefix, texLabel } from './text'
import { incidentThickness, pointMarker } from '../../presentation/point-style'
import { createColors } from './colors'
import { createPens } from './styles'
import { labelAlignment } from './label-alignment'
import { realAffinePoint } from '../../geometry/projective'
import { infinityMarkerScreens } from '../rendering/projective-points'
import type { ProgramLine } from '../../language/program'
import type { ProgramResult } from '../../language/types'
import { compileSymbolic } from './symbolic'
import { symbolicDrawing, type SymbolicObject } from './symbolic-drawing'
import { coordinate } from './symbolic-values'
import { symbolicAxesSource } from './symbolic-axes'

export interface NamedPoint { name: string; point: Point }
export interface AsymptoteScene {
  view: View
  objects: SymbolicObject[]
  labels?: readonly ScreenLabel[]
  points?: readonly NamedPoint[]
  traces?: readonly (readonly DiagramObject[])[]
  labelPlacements?: Readonly<Record<string, LabelPlacement>>
  program?: { lines: readonly ProgramLine[]; result: ProgramResult }
}

// Pattern fills are deferred in both the export and its temporary preview.
export function exportObjects<T extends DiagramObject>(objects: readonly T[], hideShading = false): T[] {
  return objects.filter(object => !object.attributes?.hidden).map(object => {
    const attributes = object.attributes ?? (hideShading && object.equation.kind === 'angle' ? defaultAngleAttributes : undefined)
    return attributes && (hideShading || attributes.fillStyle && attributes.fillStyle !== 'solid') ?
      { ...object, attributes: { ...attributes, fillColor: 'none' } } : object
  })
}

// The same temporary styling supplies exported pens, preview drawing, and label layout.
export function asymptoteObjects<T extends DiagramObject>(objects: readonly T[], settings: AsymptoteSettings, scale?: number): T[] {
  const pixels = scale === undefined ? 1 : exportPixelScale(settings, scale)
  return exportObjects(objects.map(object => {
    const equation = object.equation
    let attributes = object.attributes ?? (object.trace ? defaultTraceAttributes : equation.kind === 'angle' ? defaultAngleAttributes : defaultAttributes)
    if (settings.appearance && !object.trace) attributes = { ...restyleAttributes(attributes, appearanceAttributes(settings.appearance, {
      row: object.row ?? 0, trace: !!object.trace, kind: equation.kind === 'point' ? 'point' : equation.kind === 'region' ? 'region' : equation.kind === 'angle' ? 'angle' : 'curve',
      conic: equation.kind === 'conic' && !equation.arc,
    })), lineStyle: attributes.lineStyle }
    return { ...object, attributes: { ...attributes, size: (settings.pointSize ? sizeInPixels(settings.pointSize, attributes.size) : attributes.size * (settings.pointScale ?? 1)) * pixels,
      thickness: (settings.strokeWidth ? sizeInPixels(settings.strokeWidth, attributes.thickness) : attributes.thickness * (settings.strokeScale ?? 1)) * pixels } }
  }), settings.hideShading)
}

interface Paint { kind: 'fill' | 'draw'; path: string; pen: string; comment: string; when?: string }
interface ExportLabel { text: string; size: number; layout: LabelLayout }
interface Dot { source: string; fill: string; comment: string }

// Fuse only adjacent operations on the same path; keep every layer in order.
function paint(operations: readonly Paint[]): string[] {
  const result: string[] = []
  for (let i = 0; i < operations.length; i++) {
    const operation = operations[i], next = operations[i + 1]
    const guard = operation.when ? `if (${operation.when}) ` : ''
    if (operation.kind === 'fill' && next?.kind === 'draw' && operation.path === next.path && operation.comment === next.comment && operation.when === next.when) {
      result.push(`${guard}filldraw(${operation.path}, ${operation.pen}, ${next.pen}); // ${operation.comment}`)
      i++
    } else result.push(`${guard}${operation.kind}(${operation.path}, ${operation.pen}); // ${operation.comment}`)
  }
  return result
}

export function asymptoteSource(ctx: CanvasRenderingContext2D, scene: AsymptoteScene, settings: AsymptoteSettings): string {
  const view = { ...scene.view, decorations: exportDecorations(settings, scene.view.scale) }, bounds = visibleBounds(view)
  const unique = createNames(), references = createPointReferences(), colors = createColors(unique), pens = createPens(unique)
  const objects = asymptoteObjects(scene.objects, settings)
  const layoutObjects = asymptoteObjects(scene.objects, settings, view.scale)
  const pointDefinitions: string[] = [], definitions: string[] = []
  const crop = settings.clipBounds ?? bounds
  const program = settings.symbolic ? scene.program : undefined
  const clip = program ? { min: unique('clipMin'), max: unique('clipMax') } : undefined
  const compiler = program && compileSymbolic(program.lines, program.result, unique)
  const symbolic = compiler && symbolicDrawing(compiler, program.result, view, clip!, unique, definitions)
  const conicFills: Paint[] = [], regions: Paint[] = [], angleFills: Paint[] = [], curves: Paint[] = []
  let usesGraph = false, usesHollowDots = false
  const named = new Map<string, string>(), pointNames = new Map<DiagramObject, string>()
  function definePoint(original: string, point: Point, anonymous = false) {
    if (!anonymous && named.has(original)) return named.get(original)!
    const name = unique(original)
    pointDefinitions.push(`pair ${name} = ${pair(point)};`)
    references.add(point, name)
    if (!anonymous) named.set(original, name)
    return name
  }
  if (!symbolic) for (const entry of scene.points ?? []) if(!entry.point.cp || realAffinePoint(entry.point.cp)) definePoint(entry.name, entry.point)
  for (const object of objects) if (object.equation.kind === 'point') {
    if(object.equation.point.cp&&!realAffinePoint(object.equation.point.cp))continue
    pointNames.set(object, symbolic?.point(object) ?? definePoint(object.name ?? `P${pointNames.size + 1}`, object.equation.point, !object.name))
  }
  const point = symbolic ? pair : references.endpoint
  const options = exportLabelOptions(settings, view.scale, scene.labelPlacements)
  const pointLabels = new Map<DiagramObject, ExportLabel>(), labels: string[] = []
  const layouts = labelLayouts(ctx, view, layoutObjects, scene.labels, options)
  const outline = options.outline && layouts.length ? unique('outlinedLabel') : undefined
  const dotLabel = outline && layouts.some(layout => objects.some(object => object.row === layout.row && (object.labelKey ?? '') === layout.key && object.equation.kind === 'point')) ? unique('dotLabel') : undefined
  const pixelsToPoints = settings.unitSizeCm * 72 / 2.54 / view.scale
  const fontPen = (size: number) => size === settings.fontSizePt ? '' : `+fontsize(${number(size)})`
  for (const layout of layouts) {
    const object = objects.find(object => object.row === layout.row && (object.labelKey ?? '') === layout.key)
    const size = settings.labelSizes[labelId(layout.row, layout.key)] ?? settings.fontSizePt
    const color = colors.at(layout.color)
    const angleName = object?.equation.kind === 'angle' ? object.attributes?.label : undefined
    const caption = (object && symbolic?.angleCaption(object)) ?? asyString(angleName ?
      texAnglePrefix(angleName) + texLabel(layout.text.slice(`${angleName} = `.length)).slice(1) : texLabel(layout.text))
    if (object?.equation.kind === 'point') pointLabels.set(object, { text: caption, size, layout })
    else {
      const text = outline ? `${outline}(${caption}, ${color})` : caption
      const align = labelAlignment(layout, (0.28 * size + 0.25) / pixelsToPoints)
      const anchor = object && symbolic?.labelAnchor(object, layout) || point(toWorld(layout.anchor, view))
      labels.push(`label(${text}, ${anchor}, ${align}, ${pens.at(`${color}${fontPen(size)}`, 'labelPen')}); // Label ${drawingComment(object, layout.row)}`)
    }
  }
  function stroke(attributes: ObjectAttributes, solid = false) {
    const dash = solid ? [] : lineDash(attributes)
    return pens.at(`${colors.at(attributes.color)}+linewidth(${number(attributes.thickness)}*px)${dash.length ?
      `+linetype(new real[] {${dash.map(n => `${number(n)}*px`).join(', ')}}, scale=false, adjust=false)` : ''}`, 'curvePen')
  }
  const fill = (attributes: ObjectAttributes, evenodd = false) => pens.at(`${colors.at(regionColor(attributes))}+opacity(${number(attributes.opacity)})${evenodd ? '+evenodd' : ''}`, 'fillPen')
  let dots: Dot[] = []
  const dotFills = new Map<string, number>()
  function addObject(object: SymbolicObject, layer: readonly DiagramObject[], trace = false) {
    const geometry = object.equation
    const comment = `${trace ? 'Trace of ' : ''}${drawingComment(object)}`
    const attributes = object.attributes ?? (geometry.kind === 'angle' ? defaultAngleAttributes : defaultAttributes)
    if (geometry.kind === 'point') {
      if(geometry.point.cp&&!realAffinePoint(geometry.point.cp)) {
        for(const path of infinityMarkerScreens(geometry.point,view))curves.push({kind:'draw',path:path.map(p=>pair(toWorld(p,view))).join('--'),pen:stroke(attributes,true),comment:`Opposite-edge infinity marker for ${comment}`})
        const label=pointLabels.get(object)
        if(label)labels.push(`label(${label.text}, ${pair(toWorld(label.layout.anchor,view))}, ${labelAlignment(label.layout,0.28*label.size/pixelsToPoints)}, ${colors.at(attributes.color)}${fontPen(label.size)}); // ${comment} at infinity`)
        return
      }
      const name = trace ? point(geometry.point) : pointNames.get(object)!
      const label = trace ? undefined : pointLabels.get(object)
      const marker = pointMarker(attributes, attributes.pointStyle === 'adaptive' ? incidentThickness(geometry.point, layer) : 0)
      if (!marker.visible && !label) return
      const width = !marker.visible ? 0 : marker.innerRadius ? marker.radius - marker.innerRadius : attributes.size
      const color = colors.at(attributes.color)
      const align = label && labelAlignment(label.layout, (0.28 * label.size + 0.75 * width / 2) / pixelsToPoints)
      const style = !marker.visible ? 'NoFill' : marker.innerRadius ? `Fill(${colors.at('#ffffff')})` : 'Fill'
      usesHollowDots ||= marker.visible && marker.innerRadius > 0
      dotFills.set(style, (dotFills.get(style) ?? 0) + 1)
      dots.push({ source: `${label && dotLabel ? dotLabel : 'dot'}(${label ? `${label.text}, ` : ''}${name}, ${label ? `${align}, ` : ''}${pens.at(`${color}+linewidth(${number(width)}*px)${label ? fontPen(label.size) : ''}`, 'pointPen')}`, fill: style, comment })
      return
    }
    if (geometry.kind === 'region') {
      if (geometry.points.length < 3) return
      const path = (!trace && symbolic?.region(object)) || `${geometry.points.map(point).join('--')}--cycle`
      if (hasFill(attributes)) regions.push({ kind: 'fill', path, pen: fill(attributes, true), comment })
      if (object.regionOutline !== false) regions.push({ kind: 'draw', path, pen: stroke(attributes, true), comment })
      return
    }
    const pathAttributes = { ...attributes, thickness: attributes.thickness * view.decorations.pixelsPerAppPixel }
    const dynamic = !trace && symbolic?.paths(object, pathAttributes)
    if (dynamic) {
      if (dynamic.fill && hasFill(attributes)) (geometry.kind === 'angle' ? angleFills : conicFills)
        .push({ kind: 'fill', path: dynamic.fill, pen: fill(attributes), comment })
      curves.push({ kind: 'draw', path: dynamic.stroke, pen: stroke(attributes), comment, when: dynamic.when })
      for (const marker of dynamic.markers) curves.push({ kind: 'draw', path: marker, pen: stroke(attributes, true), comment: `Marker for ${comment}` })
      return
    }
    const paths = objectPaths(geometry, view, pathAttributes).map(path => path.kind === 'point' ?
      { kind: 'arc' as const, center: path.point, radius: 1 / view.scale, start: 0, sweep: 2 * Math.PI } : path)
    if (!paths.length) return
    const baseCount = objectBasePaths(geometry, view, pathAttributes).length
    const name = geometry.kind === 'angle' ? unique(object.name ?? 'angle') : object.name ?? 'curve'
    const native = geometry.kind === 'conic' && !geometry.arc ?
      analyticConicPaths(geometry.conic, paths, name, unique, point) :
      { definitions: [], expressions: paths.map(path => nativePath(path, point)) }
    definitions.push(...native.definitions)
    usesGraph ||= native.expressions.some(expression => expression.includes('graph('))
    // Retained construction frames make clipped endpoints meaningful references.
    if (!symbolic && geometry.kind === 'line' && object.parameterization?.kind === 'line') {
      const frame = object.parameterization, origin = references.at(frame.origin)
      const end = { x: frame.origin.x + frame.direction.x, y: frame.origin.y + frame.direction.y }
      const destination = references.at(end)
      const direction = destination !== pair(end) ? `(${destination}-${origin})` : pair(frame.direction)
      const at = (p: Point) => {
        const known = references.endpoint(p)
        if (known !== pair(p)) return known
        const t = Math.abs(frame.direction.x) >= Math.abs(frame.direction.y) ?
          (p.x - frame.origin.x) / frame.direction.x : (p.y - frame.origin.y) / frame.direction.y
        return `(${origin} + ${number(t)}*${direction})`
      }
      native.expressions = paths.map((path, index) => index < baseCount && path.kind === 'polyline' ? path.points.map(at).join('--') : nativePath(path, point))
    }
    const expressions = native.expressions.map((expression, i) => {
      if (geometry.kind === 'angle') {
        const pathName = i ? unique(`${name}_${i + 1}`) : name
        definitions.push(`path ${pathName} = ${expression};`)
        expression = pathName
      }
      curves.push({ kind: 'draw', path: expression, pen: stroke(attributes, i >= baseCount), comment: i >= baseCount ? `Marker for ${comment}` : comment })
      return expression
    })
    if (geometry.kind === 'angle' && geometry.sweep && hasFill(attributes) && (paths[0]?.kind === 'arc' || paths[0]?.kind === 'polyline')) {
      angleFills.push({ kind: 'fill', path: `${expressions[0]}--${point(geometry.vertex)}--cycle`, pen: fill(attributes), comment })
    }
    if (geometry.kind === 'conic' && !geometry.arc && hasFill(attributes)) {
      for (const [i, path] of conicFillPaths(geometry.conic, bounds, 0.35 / view.scale).entries()) {
        const boundary = expressions[Math.min(i, expressions.length - 1)]
        const closing = path.closing.length ? `--${path.closing.map(point).join('--')}--cycle` : ''
        conicFills.push({ kind: 'fill', path: `${boundary}${closing}`, pen: fill(attributes), comment })
      }
    }
  }
  const trails: (string | Dot)[] = []
  for (const sample of scene.traces ?? []) {
    const layer = asymptoteObjects(sample, settings)
    for (const object of layer) addObject(object, layer, true)
    trails.push(...paint([...conicFills.splice(0), ...regions.splice(0), ...angleFills.splice(0), ...curves.splice(0)]), ...dots)
    dots = []
  }
  for (const object of objects) addObject(object, objects)
  let defaultDotFill = 'Fill'
  for (const [fill, count] of dotFills) if (count > (dotFills.get(defaultDotFill) ?? 0)) defaultDotFill = fill
  const dotSource = (dot: Dot) => `${dot.source}${dot.fill === defaultDotFill ? '' : `, filltype=${dot.fill}`}); // ${dot.comment}`
  const symbolicAxes = clip && settings.axes?.visible ? symbolicAxesSource(clip, settings, unique, colors.at, pens.at) : undefined
  const axes = symbolicAxes?.drawing ?? (settings.axes?.visible ? axesSource(crop, settings, colors.at, pens.at) : [])
  const constructionHelpers = compiler?.helpers() ?? []
  const penDefinitions = pens.definitions()
  const sections = [
    '// Coordinates are in world units.',
    ...(compiler ? ['import geometry;'] : []),
    ...(usesGraph || constructionHelpers.some(line => line.includes('graph(')) ? ['import graph;'] : []),
    ...(settings.aopsCompatible ? [] : ['usepackage("amsmath");',
      // An enclosing LaTeX document can supply these symbols through unicode-math.
      `texpreamble(${asyString('\\makeatletter\\@ifpackageloaded{unicode-math}{}{\\usepackage{amssymb}}\\makeatother')});`,
      'usepackage("xcolor");']),
    ...(outline ? ['usepackage("contour");',
      `texpreamble(${asyString(`\\contourlength{${number(1.5 / 14)}em}`)});`] : []),
    `unitsize(${number(settings.unitSizeCm)}cm);`,
    'real px = 0.75pt;',
    `defaultpen(roundcap+roundjoin+fontsize(${number(settings.fontSizePt)}));`,
    ...(compiler && clip ? ['', '// Editable clipping box (lower-left and upper-right, in world units)',
      `pair ${clip.min} = ${coordinate({ x: crop.left, y: crop.bottom })};`,
      `pair ${clip.max} = ${coordinate({ x: crop.right, y: crop.top })};`,
      ...(compiler.inputs.length ? ['', '// Editable construction inputs', ...compiler.inputs] : []),
      ...(constructionHelpers.length ? ['', '// Construction helpers', ...constructionHelpers] : []),
      ...(compiler.definitions.length ? ['', '// Construction', ...compiler.definitions] : [])] : []),
    usesHollowDots ? 'dotfactor=1/0.22; // Hollow dot border/diameter ratio.' : 'dotfactor=1;', '', '// Colors', ...colors.definitions,
    ...(penDefinitions.length ? ['', '// Shared styles', ...penDefinitions] : []),
    ...(defaultDotFill !== 'Fill' ? ['', `dotfilltype=${defaultDotFill};`] : []),
    ...(outline ? ['', '// Keep text colors inside LaTeX contour groups.',
      `string ${outline}(string text, pen p) {`, '  real[] c = colors(p);',
      `  return ${asyString('\\textcolor[rgb]{')}+string(c[0])+","+string(c[1])+","+string(c[2])+${asyString('}{\\contour{white}{')}+text+"}}";`, '}'] : []),
    ...(dotLabel ? ['', `void ${dotLabel}(string text, pair position, pair alignment, pen p, filltype filltype=dotfilltype) {`,
      `  dot(${outline}(text, p), position, alignment, p, filltype=filltype);`, '}'] : []),
    ...(!compiler || pointDefinitions.length ? ['', compiler ? '// Point snapshots' : '// Points', ...pointDefinitions] : []),
    ...(definitions.length ? ['', compiler ? '// Paths and drawing helpers' : '// Angles and parametric curves', ...definitions] : []),
    ...(symbolicAxes ? ['', ...symbolicAxes.definitions] : []),
    '', '// Drawing', ...axes, ...trails.map(command => typeof command === 'string' ? command : dotSource(command)),
    ...paint([...conicFills, ...regions, ...angleFills, ...curves]), ...dots.map(dotSource),
    ...(labels.length ? ['', '// Labels', ...labels] : []),
    ...(settings.clipBounds ? ['', '// Clip drawing',
      `clip(currentpicture, box(${clip?.min ?? pair({ x: crop.left, y: crop.bottom })}, ${clip?.max ?? pair({ x: crop.right, y: crop.top })}));`] : []), '',
  ]
  return pens.resolve(sections.join('\n'))
}

function drawingComment(object?: DiagramObject, row?: number): string {
  const geometry = object?.equation
  let kind = 'Object'
  if (geometry?.kind === 'line') kind = geometry.inequality && object?.attributes?.lineExtent?.mode !== 'outermost' ? 'Segment' : 'Line'
  else if (geometry?.kind === 'conic') {
    const circle = geometry.conic.a !== 0 && geometry.conic.a === geometry.conic.c && geometry.conic.b === 0
    kind = geometry.arc ? 'Arc' : circle ? 'Circle' : 'Conic'
  } else if (geometry) kind = geometry.kind === 'point' ? 'Point' : geometry.kind === 'region' ? 'Polygon' : 'Angle'
  const name = object?.name ?? `row ${object?.row ?? row ?? '?'}`
  return `${kind} ${name}`.replace(/[\r\n\u2028\u2029]/g, ' ')
}

function axesSource(bounds: Bounds, settings: AsymptoteSettings, color: (hex: string) => string, style: (expression: string, role: string) => string): string[] {
  const axes = settings.axes!, { lines, labels } = axisLayout(bounds, axes, settings.unitSizeCm)
  const result = ['// Coordinate axes']
  const arrow = `, Arrow(size=${number(axisArrowSizeBp(settings))})`
  for (const line of lines) {
    const pen = `${color(line.grid ? '#dddddd' : '#555555')}+linewidth(${line.grid ? '0.3' : '0.6'}pt)`
    const dash = !line.grid && !line.tick && axes.style === 'dashed' ? '+linetype(new real[] {3pt, 2pt}, scale=false, adjust=false)' : ''
    result.push(`draw(${pair(line.a)}--${pair(line.b)}, ${style(pen + dash, line.grid ? 'gridPen' : 'axisPen')}${line.arrow ? arrow : ''}); // ${line.grid ? 'Gridline' : line.tick ? 'Axis tick' : line.a.y === line.b.y ? 'Horizontal axis' : 'Vertical axis'}`)
  }
  for (const label of labels) {
    result.push(`label(${asyString(texLabel(label.text))}, ${pair(label.point)}, ${label.align}, ${style(`${color('#555555')}+fontsize(${number(axes.fontSizePt)})`, 'axisLabelPen')}); // Axis label`)
  }
  return result
}
