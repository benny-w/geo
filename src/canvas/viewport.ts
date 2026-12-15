import { homogeneous, pointClass, projectivePoint } from '../geometry/projective'
/*
 * Owns Canvas sizing, redraw scheduling, picking, and object-drag coordination.
 * createViewport() binds the canvas lifecycle; renderFrame() draws and updates hover;
 * invalidate() coalesces redraws; resize() updates CSS dimensions; renderFrame()
 * resizes the DPR bitmap immediately before drawing so it never presents an empty resize;
 * watchPixelRatio() subscribes to density changes; onPixelRatioChange() renews it.
 * Interaction callbacks select hits, track hover, and translate object move()/finish()
 * into document drag callbacks. cancelDrag() cancels the active gesture; dispose()
 * releases observers, listeners, interaction, and pending animation frames.
 */
import type { Bounds, Geometry, Point } from '../geometry/types'
import { outermostLine } from './rendering/line-arrows'
import type { LineExtent } from '../presentation/attributes'
import { framingPoints } from './view-fitting'
import { errors } from '../errors'
import type { DisplayedGraph } from '../language/types'
import type { DiagramObject } from './rendering/renderer'
import { bindInteraction, type ObjectDrag } from './interaction'
import { draw } from './rendering/renderer'
import { hitTestLabels, labelAnchor, labelId, labelLayouts, limitLabelOffset, type ScreenLabel, type WorldLabel, type LabelOptions } from './rendering/labels'
import { labelFont } from './rendering/label-text'
import { parameterAt, pointAt } from '../geometry/parameterization'
import type { LabelPlacement } from '../presentation/attributes'
import { hitTestEquations, hitTestPoints, hitTestRectangle } from './rendering/hit-test'
import { hitSelectionIndicator } from './rendering/selection'
import { toWorld, toScreen, visibleBounds, type ScreenPoint, type ScreenRect, type View, viewContainingPoints, viewRevealingPoint, type ViewState } from './view'
import { getSettings } from '../settings/model'
import { pointPlacement } from './point-placement'
import { createThumbnail } from './thumbnail'
import { createTraceLayer } from './rendering/traces'
import type { PlacementCurve, PointPlacement } from '../document/point-placement'
import { exportDecorations, exportLabelOptions, type AsymptoteSettings } from '../presentation/asymptote'
import { asymptoteSource, asymptoteObjects, type AsymptoteScene, type NamedPoint } from './asymptote/source'
import { cropCursor, cropSides, cropEdge, cropRectangle, drawCropBox, startCropDrag } from './asymptote/crop'
import { diagramBounds, frameCenter, type AsymptoteLayout } from '../presentation/asymptote-layout'
import { initialUnitSize } from '../presentation/asymptote'
import { createPaperCamera, drawPaper, paperDiagramView, type PaperCamera } from './asymptote/paper'
import { axisHit, drawExportAxes } from './asymptote/axes'
import type { CanvasImage, ImagePlacement } from '../document/images'
import { createImageRenderer, pickImage } from './rendering/images'
import { resizeCursor } from './rendering/resize-handles'

export interface ObjectDragging {
  targets(): ReadonlyMap<number, readonly number[]>
  isPointDraggable(row: number): boolean
  // Translation receives a world-space delta; point modes receive a world position.
  start(rows: readonly number[], pointRow?: number): 'translation' | 'point' | 'constrained' | undefined
  move(point: Point): void
  finish(cancelled: boolean): void
}

export interface PointConstruction {
  isActive(): boolean
  curves(view: View): readonly PlacementCurve[]
  create(placement: PointPlacement): void
  acceptObject?(geometry: Geometry): boolean
  overlay?(): readonly Geometry[]
  reusePoints?(): boolean
  rawPointer?(): boolean
  preview?(placement: PointPlacement): readonly Geometry[]
  cancel?(): void
}

export type SelectionMode = 'replace' | 'toggle' | 'add'
interface ViewportOptions {
  onRender?(view: View | undefined): void
  navigationOnly?(): boolean
  images?(): readonly CanvasImage[]
  selectedImage?(): string | undefined
  selectImage?(id?: string): void
  imageDragging?: { start(): void; move(id: string, placement: ImagePlacement): void; finish(cancelled: boolean): void }
  labels?: LabelOptions
  namedPoints?(): readonly NamedPoint[]
  traceKeys?(): ReadonlySet<string>
  initialView?: ViewState
  onViewChange?(): void
  onViewStart?(): void
  onViewFinish?(cancelled: boolean): void
  axesVisible?(): boolean
  onContextMenu?(point: ScreenPoint, rows: readonly number[]): void
  onAsymptoteLayoutChange?(layout: AsymptoteLayout, clipBounds: Bounds): void
  onAsymptoteUnitChange?(unit: number): void
  onAsymptoteAxesChange?(axes: NonNullable<AsymptoteSettings['axes']>): void
  asymptoteLabels?: {
    placements(): Readonly<Record<string, LabelPlacement>>
    move(row: number, key: string, placement: LabelPlacement | undefined): void
  }
  lineExtensionDragging?: {
    start(): void
    move(row: number, extent: LineExtent): void
    finish(cancelled: boolean): void
  }
  labelDragging?: {
    start(): void
    move(row: number, key: string, placement: LabelPlacement): void
    finish(cancelled: boolean): void
  }
}

// Owns the canvas lifecycle: view, frame scheduling, resizing, and display density.
export function createViewport(canvas: HTMLCanvasElement, getGraphs: () => (DisplayedGraph & DiagramObject & { sourceEquation?: Geometry })[], onSelect?: (rows: number[], mode?: SelectionMode) => void, getSelectedRows: () => ReadonlySet<number> = () => new Set(), objectDragging?: ObjectDragging, isInteractionBlocked = () => false, getLabels: (includeUnlabeled?: boolean) => readonly (ScreenLabel | WorldLabel)[] = () => [], construction?: PointConstruction, options: ViewportOptions = {}) {
  const context = canvas.getContext('2d')
  if (!context) throw errors.canvasUnavailable()
  const traces = createTraceLayer(canvas.ownerDocument)
  const images = createImageRenderer(canvas.ownerDocument, invalidate)
  // Trace ink is a visual output; it must not cover the original drag handles.
  const interactiveGraphs = () => (exportPreview ? asymptoteObjects(getGraphs(), exportPreview.settings, previewView.scale) : getGraphs()).filter(graph => !graph.trace)
  const pointPriority = (graphs: readonly DisplayedGraph[]) => (index: number) => objectDragging?.isPointDraggable(graphs[index].row) ?? false
  const view: View = { center: { ...options.initialView?.center ?? { x: 0, y: 0 } }, scale: options.initialView?.scale ?? 60, width: 0, height: 0, ...(options.initialView?.rotation ? { rotation: options.initialView.rotation } : {}) }
  let frame = 0
  let pixelRatioQuery: MediaQueryList
  let hoverPoint: ScreenPoint | null = null
  let constructionPreview: readonly Geometry[] = []
  let selectionBox: ScreenRect | undefined
  let exportPreview: { view: View; settings: AsymptoteSettings } | undefined
  let paper: PaperCamera
  let fitPaperWidth = false
  let paperDimensions = { width: 0, height: 0 }
  let previewCanvas: HTMLCanvasElement | undefined
  const previewView: View = { ...view, center: { ...view.center } }
  const previewCropView: View = { ...previewView }
  let previewHover: ScreenPoint | null = null

  function previewFrame() {
    const frameView = exportPreview!.view
    // Keep the default fitted through sidebar resizing until the paper is navigated.
    if (fitPaperWidth) paper = createPaperCamera(view)
    else {
      paper.center.x += (view.width - paperDimensions.width) / 2
      paper.center.y += (view.height - paperDimensions.height) / 2
    }
    paperDimensions = { width: view.width, height: view.height }
    const settings = exportPreview!.settings, layout = settings.layout!
    // The printed frame always stays centered on the paper, including restored layouts.
    const halfWidth = (layout.frame.right - layout.frame.left) / 2, halfHeight = (layout.frame.top - layout.frame.bottom) / 2
    layout.frame = { left: -halfWidth, right: halfWidth, bottom: -halfHeight, top: halfHeight }
    settings.clipBounds = diagramBounds(settings)
    Object.assign(previewCropView, paperDiagramView(view, paper, 1, { x: 0, y: 0 }))
    Object.assign(previewView, paperDiagramView(view, paper, settings.unitSizeCm, layout.center, frameCenter(layout.frame)))
    // A stable reference scale keeps saved label offsets independent of the normal camera.
    Object.assign(frameView, { center: { ...layout.center }, scale: 60,
      width: (settings.clipBounds.right - settings.clipBounds.left) * 60,
      height: (settings.clipBounds.top - settings.clipBounds.bottom) * 60 })
    const ratio = previewView.scale / frameView.scale
    const corner = toScreen(toWorld({ x: 0, y: 0 }, frameView), previewView)
    return { ratio, x: corner.x, y: corner.y }
  }

  function screenLabels(frameView = view, includeUnlabeled = false): ScreenLabel[] {
    const appearance = exportPreview?.settings.appearance
    return (appearance && !appearance.distanceLabels ? [] : getLabels(includeUnlabeled || !!appearance)).map(label => {
      const positioned = 'worldAnchor' in label ? { ...label, anchor: toScreen(label.worldAnchor, frameView) } : label
      return appearance ? { ...positioned, color: appearance.curveColor } : positioned
    })
  }

  function previewLabelOptions() {
    return exportLabelOptions(exportPreview!.settings, exportPreview!.view.scale, options.asymptoteLabels?.placements())
  }

  function previewLabelAt(pointer: ScreenPoint) {
    const { view: frameView, settings } = exportPreview!
    const view = { ...frameView, decorations: exportDecorations(settings, frameView.scale) }
    return hitTestLabels(labelLayouts(context!, view, asymptoteObjects(getGraphs(), settings, view.scale), screenLabels(view), previewLabelOptions()),
      toScreen(toWorld(pointer, previewView), view))
  }

  function cropHover(point: ScreenPoint | null) {
    const bounds = exportPreview?.settings.layout?.frame
    const cursor = point && bounds ? cropCursor(cropSides(bounds, previewCropView, point)) ??
      (axisHit(toWorld(point, previewView), previewView, exportPreview!.settings.clipBounds!, exportPreview?.settings.axes).length ? 'move' : undefined) : undefined
    resizeHover(cursor)
  }

  function resizeHover(cursor?: string) {
    for (const name of ['horizontal', 'vertical', 'nwse', 'nesw']) canvas.classList.toggle(`resize-${name}`, name === cursor)
    canvas.classList.toggle('move-handle', cursor === 'move')
  }

  function notifyLayout() {
    previewFrame()
    options.onAsymptoteLayoutChange?.(structuredClone(exportPreview!.settings.layout!), { ...exportPreview!.settings.clipBounds! })
    invalidate()
  }

  function changeCrop(bounds: Bounds) {
    exportPreview!.settings.layout!.frame = { ...bounds }
    notifyLayout()
  }

  function startPreviewLabelDrag(pointer: ScreenPoint): ObjectDrag | undefined {
    const dragging = options.asymptoteLabels, label = previewLabelAt(pointer)
    if (!dragging || label?.row === undefined) return
    const row = label.row, frameView = exportPreview!.view
    const start = toScreen(toWorld(pointer, previewView), frameView)
    const before = dragging.placements()[labelId(row, label.key)]
    const graph = getGraphs().find(graph => graph.row === row && (graph.labelKey ?? '') === label.key)
    const frame = graph?.parameterization
    let moved = false
    return {
      move(pointer) {
        const position = toScreen(toWorld(pointer, previewView), frameView)
        const origin = { x: label.origin.x + position.x - start.x, y: label.origin.y + position.y - start.y }
        const parameter = frame?.kind === 'line' && !frame.segment && !frame.ray ? parameterAt(frame, toWorld(origin, frameView)) : label.placement?.parameter
        const anchor = parameter && frame && parameter.kind === frame.kind ? toScreen(pointAt(frame, parameter)!, frameView) : label.anchor
        moved = true
        dragging.move(row, label.key, { parameter, offset: limitLabelOffset({ x: origin.x - anchor.x, y: origin.y - anchor.y }, label.fontSize) })
        invalidate()
      },
      finish(cancelled) { if (moved && cancelled) { dragging.move(row, label.key, before); invalidate() } },
    }
  }

  function labelAt(pointer: ScreenPoint, selectedOnly = false) {
    const selected = getSelectedRows()
    const graphs = getGraphs()
    const eligible = new Set(graphs.filter(graph => !graph.trace && (selected.has(graph.row) || !selectedOnly && graph.equation.kind === 'point')).map(graph => graph.row))
    const labels = screenLabels()
    for (const label of labels) if (label.row !== undefined && selected.has(label.row)) eligible.add(label.row)
    // Use the complete scene, exactly as drawing does, before filtering pick targets.
    const layouts = labelLayouts(context!, view, graphs, labels, options.labels, constructionPreview)
      .filter(layout => layout.row !== undefined && eligible.has(layout.row))
    return hitTestLabels(layouts, pointer)
  }

  function inBounds(point: ScreenPoint) {
    return point.x >= 0 && point.y >= 0 && point.x < view.width && point.y < view.height
  }

  function selectionIndicatorAt(pointer: ScreenPoint, graphs?: readonly (DisplayedGraph & DiagramObject)[]) {
    const selected = getSelectedRows()
    if (!selected.size || !view.width || !view.height) return
    return hitSelectionIndicator(context!, view, (graphs ?? interactiveGraphs()).filter(graph => selected.has(graph.row)), pointer)
  }

  const placementAt = (pointer: ScreenPoint, graphs = interactiveGraphs()): PointPlacement => {
    if (construction?.rawPointer?.()) return { point: toWorld(pointer, view) }
    if (construction?.acceptObject) {
      const eligible = graphs.filter(graph => construction.acceptObject!(graph.sourceEquation ?? graph.equation))
      const [index] = hitTestEquations(context, view, eligible.map(graph => graph.equation), pointer, index => eligible[index].attributes, true, pointPriority(eligible))
      const object = index === undefined ? undefined : eligible[index]
      if (object) {
        const placement = object.equation.kind === 'point' ? undefined : pointPlacement(pointer, view, construction.curves(view))
        return { point: object.equation.kind === 'point' ? object.equation.point : placement!.point,
          constraint: placement?.constraint, object: { ...object, equation: object.sourceEquation ?? object.equation }, ...(object.equation.kind === 'point' ? { existing: { row: object.row } } : {}) }
      }
    }
    if (construction?.reusePoints?.()) {
      const index = hitTestPoints(context, view, graphs.map(graph => graph.equation), pointer, index => graphs[index].attributes, pointPriority(graphs))
      const graph = index === undefined ? undefined : graphs[index]
      if (graph?.equation.kind === 'point') return { point: graph.equation.point, existing: { row: graph.row } }
    }
    return pointPlacement(pointer, view, construction?.curves(view) ?? [])
  }

  const renderFrame = () => {
    frame = 0
    // Changing either bitmap dimension clears it. Resize and redraw in the same
    // frame, retaining the previous image until its replacement is ready.
    const dpr = window.devicePixelRatio || 1
    const width = Math.round(view.width * dpr), height = Math.round(view.height * dpr)
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const graphs = getGraphs()
    options.onRender?.(exportPreview ? undefined : view)
    if (exportPreview) {
      constructionPreview = []
      const { view: exportView, settings } = exportPreview
      const { ratio, x, y } = previewFrame()
      const frameView = { ...exportView, decorations: exportDecorations(settings, exportView.scale) }
      const appearance = (objects: readonly DiagramObject[]) => asymptoteObjects(objects, settings, frameView.scale)
      previewCanvas ??= canvas.ownerDocument.createElement('canvas')
      // Large physical sizes must not allocate an unbounded backing bitmap.
      previewCanvas.width = Math.max(1, Math.min(4096, Math.round(frameView.width * ratio * dpr)))
      previewCanvas.height = Math.max(1, Math.min(4096, Math.round(frameView.height * ratio * dpr)))
      const previewContext = previewCanvas.getContext('2d')!
      traces.update(graphs, exportView, previewCanvas.width, previewCanvas.height, options.traceKeys?.())
      draw(previewContext, frameView, appearance(graphs), new Set(), screenLabels(frameView), new Set(), undefined, undefined,
        false, (ctx, view) => traces.draw(ctx, view, appearance), previewLabelOptions(),
        (ctx, view) => drawExportAxes(ctx, view, settings.clipBounds!, settings))
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, view.width, view.height)
      context.fillStyle = '#eef0f2'
      context.fillRect(0, 0, view.width, view.height)
      drawPaper(context, paper)
      const crop = cropRectangle(settings.layout!.frame, previewCropView)
      context.save()
      context.beginPath(); context.rect(crop.left, crop.top, crop.right - crop.left, crop.bottom - crop.top); context.clip()
      context.fillStyle = '#ffffff'; context.fillRect(crop.left, crop.top, crop.right - crop.left, crop.bottom - crop.top)
      context.drawImage(previewCanvas, x, y, frameView.width * ratio, frameView.height * ratio)
      context.restore()
      if (settings.clipBounds) drawCropBox(context, previewCropView, settings.layout!.frame)
      const pickable = interactiveGraphs()
      cropHover(previewHover)
      canvas.classList.toggle('hovering', !!previewHover && !cropSides(settings.layout!.frame, previewCropView, previewHover).length && (!!previewLabelAt(previewHover) || hitTestPoints(context, previewView, pickable.map(graph => graph.equation),
        previewHover, index => pickable[index].attributes, pointPriority(pickable)) !== undefined))
      return
    }
    const pickable = graphs.filter(graph => !graph.trace)
    const rows = getSelectedRows()
    const selected = new Set(graphs.flatMap((graph, index) => rows.has(graph.row) ? [index] : []))
    const placement = hoverPoint && !selectionBox && construction?.isActive() && !isInteractionBlocked() && inBounds(hoverPoint)
      ? placementAt(hoverPoint, pickable) : undefined
    const constraint = placement?.constraint
    const targets = constraint?.kind === 'curve' ? [constraint.curve] :
      constraint?.kind === 'intersection' ? [constraint.first, constraint.second] : []
    const highlighted = new Set(graphs.flatMap((graph, index) =>
      placement?.object?.equation === (graph.sourceEquation ?? graph.equation) || placement?.existing?.row === graph.row || targets.some(target =>
        target.row === graph.row && target.equation === (graph.sourceEquation ?? graph.equation)) ? [index] : []))
    constructionPreview = getSettings().canvas.constructionPreview ? [
      ...(placement ? construction?.preview?.(placement) ?? [] : []),
      ...(construction?.overlay?.() ?? []),
    ] : []
    const traceCanvas = traces.update(graphs, view, width, height, options.traceKeys?.())
    draw(context, view, graphs, selected, screenLabels(), highlighted, constructionPreview, selectionBox, options.axesVisible?.() ?? true, traceCanvas, options.labels,
      (ctx, frameView) => images.draw(ctx, frameView, options.images?.() ?? [], options.selectedImage?.()))
    const hovering = !options.navigationOnly?.() && (!!placement?.object || !!placement?.existing || !!constraint || !construction?.isActive() && hoverPoint && hoverPoint.x >= 0 && hoverPoint.y >= 0 &&
      hoverPoint.x < view.width && hoverPoint.y < view.height &&
      (!!selectionIndicatorAt(hoverPoint, pickable) || !!labelAt(hoverPoint) || hitTestEquations(context, view, pickable.map(graph => graph.equation), hoverPoint,
        index => pickable[index].attributes, false, pointPriority(pickable)).length > 0))
    const image = !options.navigationOnly?.() && !hovering && !construction?.isActive() && !isInteractionBlocked() && hoverPoint &&
      pickImage(options.images?.() ?? [], view, hoverPoint, options.selectedImage?.())
    resizeHover(image ? image.corner ? resizeCursor(['right', 'bottom'], view.rotation) : 'move' : undefined)
    if (hovering) canvas.classList.add('hovering')
    else canvas.classList.remove('hovering')
  }

  function invalidate() {
    if (frame) return
    frame = requestAnimationFrame(renderFrame)
  }

  function resize() {
    const rect = canvas.getBoundingClientRect()
    view.width = rect.width
    view.height = rect.height
    if (exportPreview) previewFrame()
    invalidate()
  }

  // Moving between displays can change DPR without changing CSS dimensions.
  function watchPixelRatio() {
    pixelRatioQuery?.removeEventListener('change', onPixelRatioChange)
    pixelRatioQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    pixelRatioQuery.addEventListener('change', onPixelRatioChange, { once: true })
  }

  function onPixelRatioChange() {
    resize()
    watchPixelRatio()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  window.addEventListener('resize', resize)
  // Canvas text does not repaint itself when web fonts finish loading. Remeasure
  // both drawing and picking on the next frame, even if the diagram is idle.
  const fonts = canvas.ownerDocument?.fonts
  fonts?.addEventListener('loadingdone', invalidate)
  void fonts?.load(labelFont, 'Aa0α').catch(() => {})
  function startObjectDrag(pointer: ScreenPoint, dragView: View, pointOnly = false): ObjectDrag | undefined {
    if (!objectDragging) return
    const graphs = interactiveGraphs()
    const targets = objectDragging.targets()
    const selected = getSelectedRows()
    const pointHit = hitTestPoints(context!, dragView, graphs.map(graph => graph.equation), pointer,
      index => graphs[index].attributes, pointPriority(graphs), index => selected.has(graphs[index].row))
    if (pointOnly && pointHit === undefined) return
    if (pointHit === undefined && !graphs.some(graph => graph.equation.kind !== 'point' && targets.has(graph.row))) return
    const hits = pointHit !== undefined ? [pointHit] :
      hitTestEquations(context!, dragView, graphs.map(graph => graph.equation), pointer, index => graphs[index].attributes, false, pointPriority(graphs))
    if (!hits.length) return
    const graph = graphs[hits[0]]
    const point = graph.equation.kind === 'point' ? graph.equation.point : undefined
    const selectedOrigins = new Set([...selected].flatMap(row => targets.get(row) ?? []))
    // A selected shape's vertices and point aliases also serve as handles for the selection.
    const keepSelection = hits.some(index => selected.has(graphs[index].row)) ||
      !!point && (targets.get(graph.row)?.some(origin => selectedOrigins.has(origin)) ?? false)
    const rows = keepSelection ? [...selected] : [...new Set(hits.map(index => graphs[index].row))]
    if (!point && !rows.some(row => targets.has(row))) return
    const initial = point ? toScreen(point, dragView) : pointer
    const offset = { x: pointer.x - initial.x, y: pointer.y - initial.y }
    const start = toWorld(pointer, dragView)
    let started = false
    let movement: ReturnType<ObjectDragging['start']>
    return {
      move(position) {
        if (!started) {
          started = true
          if (!keepSelection) onSelect?.(rows)
          movement = objectDragging.start(rows, point ? graph.row : undefined)
        }
        if (!movement) return
        const world = toWorld(position, dragView)
        if(movement!=='translation'&&point?.cp && pointClass(point.cp)==='infinite') {
          const x=world.x-dragView.center.x,y=world.y-dragView.center.y
          if(x||y)objectDragging.move(projectivePoint(homogeneous(x,y,0)))
          return
        }
        objectDragging.move(movement === 'translation' ? { x: world.x - start.x, y: world.y - start.y } :
          toWorld(movement === 'constrained' ? position : { x: position.x - offset.x, y: position.y - offset.y }, dragView))
      },
      finish(cancelled) { if (started) objectDragging.finish(cancelled) },
    }
  }

  function lineExtensionAt(pointer: ScreenPoint, dragView: View) {
    const graphs = interactiveGraphs()
    // Yield to visible point markers; padded point picking overlaps default arrow tips.
    if (graphs.some(graph => {
      if (graph.equation.kind !== 'point') return false
      const point = toScreen(graph.equation.point, dragView)
      return Math.hypot(pointer.x - point.x, pointer.y - point.y) <= (graph.attributes?.size ?? 8) / 2 + 2
    })) return
    for (const graph of [...graphs].reverse()) {
      const line = outermostLine(graph.equation, exportPreview?.view ?? dragView, graph.attributes)
      if (!line || graph.attributes?.hidden) continue
      for (const [tip, key, distance, sign] of [[line.a, 'startExtension', line.start, -1], [line.b, 'endExtension', line.end, 1]] as const) {
        const screen = toScreen(tip, dragView)
        if (Math.hypot(screen.x - pointer.x, screen.y - pointer.y) <= 10) return { graph, line, key, distance, sign }
      }
    }
  }

  function startLineExtensionDrag(pointer: ScreenPoint, dragView: View): ObjectDrag | undefined {
    const arrows = options.lineExtensionDragging, hit = arrows && lineExtensionAt(pointer, dragView)
    if (!arrows || !hit) return
    const { graph, line, key, distance, sign } = hit, start = toWorld(pointer, dragView)
    let started = false
    return {
      move(position) {
        if (!started) { arrows.start(); started = true }
        const world = toWorld(position, dragView)
        const delta = ((world.x - start.x) * line.along.x + (world.y - start.y) * line.along.y) * sign
        arrows.move(graph.row, { ...graph.attributes!.lineExtent!, startExtension: line.start, endExtension: line.end,
          [key]: Math.min(1e12, Math.max(0, distance + delta)) })
      },
      finish(cancelled) { if (started) arrows.finish(cancelled) },
    }
  }

  const disposeInteraction = bindInteraction(canvas, view, () => {
    invalidate()
    options.onViewChange?.()
  }, (point, additive) => {
    if (options.navigationOnly?.()) return
    if (construction?.isActive() && !additive) {
      if (!inBounds(point)) return
      construction.create(placementAt(point))
      return
    }
    const target = !additive && selectionIndicatorAt(point)
    if (target) {
      options.onViewStart?.()
      Object.assign(view, viewRevealingPoint(target, view))
      invalidate()
      options.onViewChange?.()
      options.onViewFinish?.(false)
      return
    }
    const arrow = lineExtensionAt(point, view)
    if (arrow) { onSelect?.([arrow.graph.row], additive ? 'toggle' : 'replace'); return }
    const label = labelAt(point)
    if (label?.row !== undefined) {
      const selected = getSelectedRows()
      onSelect?.(!additive && selected.has(label.row) ? [...selected] : [label.row], additive ? 'toggle' : 'replace')
      return
    }
    const graphs = interactiveGraphs()
    const hits = hitTestEquations(context, view, graphs.map(graph => graph.equation), point, index => graphs[index].attributes, false, pointPriority(graphs))
    const image = !hits.length && pickImage(options.images?.() ?? [], view, point, options.selectedImage?.())
    options.selectImage?.(image ? image.image.id : undefined)
    if (image) return
    onSelect?.(hits.map(index => graphs[index].row), additive ? 'toggle' : 'replace')
  }, point => {
    if (options.navigationOnly?.()) { hoverPoint = null; return }
    hoverPoint = point
    if (point || construction?.isActive()) invalidate()
    if (!point) { canvas.classList.remove('hovering'); resizeHover() }
  }, pointer => {
    if (options.navigationOnly?.() || construction?.isActive()) return
    if (selectionIndicatorAt(pointer)) return { move() {}, finish() {} }
    const arrow = startLineExtensionDrag(pointer, view)
    if (arrow) return arrow
    const label = getSettings().canvas.labelDragging && options.labelDragging && labelAt(pointer, true)
    if (label && label.row !== undefined) {
      const dragging = options.labelDragging!
      const row = label.row
      const offset = { x: label.origin.x - label.anchor.x, y: label.origin.y - label.anchor.y }
      const graph = getGraphs().find(graph => graph.row === row && (graph.labelKey ?? '') === label.key)
      const frame = graph?.parameterization
      const line = frame?.kind === 'line' && !frame.segment && !frame.ray ? frame : undefined
      let started = false
      return {
        move(position) {
          if (!started) { dragging.start(); started = true }
          const origin = { x: label.origin.x + position.x - pointer.x, y: label.origin.y + position.y - pointer.y }
          if (line) {
            const parameter = parameterAt(line, toWorld(origin, view))
            const anchor = toScreen(pointAt(line, parameter)!, view)
            dragging.move(row, label.key, { parameter, offset: limitLabelOffset({ x: origin.x - anchor.x, y: origin.y - anchor.y }, label.fontSize) })
          } else {
            dragging.move(row, label.key, { ...label.placement, offset: limitLabelOffset({
              x: offset.x + position.x - pointer.x, y: offset.y + position.y - pointer.y,
            }, label.fontSize) })
          }
        },
        finish(cancelled) { if (started) dragging.finish(cancelled) },
      }
    }
    const geometry = startObjectDrag(pointer, view)
    if (geometry) return geometry
    const imageObjects = options.images?.() ?? []
    if (!imageObjects.length) return
    const graphs = interactiveGraphs()
    if (hitTestEquations(context, view, graphs.map(graph => graph.equation), pointer, index => graphs[index].attributes, false, pointPriority(graphs)).length) return
    const hit = pickImage(imageObjects, view, pointer, options.selectedImage?.())
    if (!hit || !options.imageDragging) return
    const { image, corner } = hit, dragging = options.imageDragging
    const start = toWorld(pointer, view)
    let moved = false
    return {
      move(position) {
        if (!moved) { options.selectImage?.(image.id); dragging.start(); moved = true }
        const world = toWorld(position, view)
        if (corner) {
          const left = image.center.x - image.width / 2, top = image.center.y + image.height / 2
          const ratio = image.height / image.width
          const width = Math.max(20 / view.scale, (world.x - left + (top - world.y) * ratio) / (1 + ratio * ratio))
          dragging.move(image.id, { center: { x: left + width / 2, y: top - width * ratio / 2 }, width, height: width * ratio })
        } else dragging.move(image.id, { ...image, center: { x: image.center.x + world.x - start.x, y: image.center.y + world.y - start.y } })
      },
      finish(cancelled) { if (moved) dragging.finish(cancelled) },
    }
  }, () => !!exportPreview || isInteractionBlocked(), () => true, point => {
    if (construction?.isActive()) { hoverPoint = point; invalidate() }
    return false
  }, {
    start() { construction?.cancel?.() },
    change(rectangle) { selectionBox = rectangle; invalidate() },
    finish(rectangle, additive) {
      if (options.navigationOnly?.()) return
      const graphs = interactiveGraphs()
      const rows = hitTestRectangle(view, graphs.map(graph => graph.equation), rectangle, index => graphs[index].attributes).map(index => graphs[index].row)
      onSelect?.(rows, additive ? 'add' : 'replace')
    },
  }, { start: () => options.onViewStart?.(), finish: cancelled => options.onViewFinish?.(cancelled) }, point => {
    if (exportPreview || options.navigationOnly?.()) return
    const graphs = interactiveGraphs()
    const label = labelAt(point)
    const rows = label?.row !== undefined ? [label.row] : hitTestEquations(context, view,
      graphs.map(graph => graph.equation), point, index => graphs[index].attributes, false, pointPriority(graphs)).map(index => graphs[index].row)
    const rect = canvas.getBoundingClientRect()
    options.onContextMenu?.({ x: point.x + rect.left, y: point.y + rect.top }, rows)
  }, () => true, () => !!construction?.isActive())
  function insideCrop(pointer: ScreenPoint) {
    const p = toWorld(pointer, previewView), b = exportPreview!.settings.clipBounds!
    return p.x >= b.left && p.x <= b.right && p.y >= b.bottom && p.y <= b.top
  }

  function paperDrag(pointer: ScreenPoint): ObjectDrag {
    const camera = { ...paper.center }, wasFitted = fitPaperWidth
    const move = (position: ScreenPoint) => {
      fitPaperWidth = false
      paper.center = { x: camera.x + position.x - pointer.x, y: camera.y + position.y - pointer.y }
      previewFrame(); invalidate()
    }
    return { move, finish(cancelled) { if (cancelled) { move(pointer); fitPaperWidth = wasFitted } } }
  }

  function panDiagram(pointer: ScreenPoint): ObjectDrag {
    const before = { ...exportPreview!.settings.layout!.center }, scale = previewView.scale
    const move = (position: ScreenPoint) => {
      exportPreview!.settings.layout!.center = { x: before.x - (position.x - pointer.x) / scale,
        y: before.y + (position.y - pointer.y) / scale }
      notifyLayout()
    }
    return { move, finish(cancelled) { if (cancelled) move(pointer) } }
  }

  function startAxisDrag(pointer: ScreenPoint): ObjectDrag | undefined {
    const settings = exportPreview!.settings, axes = settings.axes
    const hit = axisHit(toWorld(pointer, previewView), previewView, settings.clipBounds!, axes)
    if (!axes || !hit.length) return
    const before = structuredClone(axes), start = toWorld(pointer, previewView)
    const change = (origin: Point) => {
      const next = { ...before, origin }
      exportPreview!.settings.axes = next; options.onAsymptoteAxesChange?.(next); invalidate()
    }
    return { move(position) {
      const p = toWorld(position, previewView)
      change({ x: before.origin.x + (hit.includes('y') ? p.x - start.x : 0), y: before.origin.y + (hit.includes('x') ? p.y - start.y : 0) })
    }, finish(cancelled) { if (cancelled) change(before.origin) } }
  }

  function startPreviewDrag(pointer: ScreenPoint): ObjectDrag | undefined {
    const settings = exportPreview!.settings
    const crop = startCropDrag(settings.layout!.frame, { left: -10000, right: 10000, bottom: -10000, top: 10000 }, previewCropView, pointer, changeCrop)
    if (crop) return crop
    // Consume border drags so they cannot fall through to camera panning.
    if (cropEdge(settings.layout!.frame, previewCropView, pointer)) return { move() {}, finish() {} }
    if (!insideCrop(pointer)) return paperDrag(pointer)
    return startPreviewLabelDrag(pointer) ?? startLineExtensionDrag(pointer, previewView) ?? startObjectDrag(pointer, previewView, true) ?? startAxisDrag(pointer) ?? panDiagram(pointer)
  }

  function zoomPreview(pointer: ScreenPoint, factor: number) {
    if (insideCrop(pointer)) {
      const unit = Math.max(0.000001, Math.min(10000, exportPreview!.settings.unitSizeCm * factor))
      exportPreview!.settings.unitSizeCm = unit
      options.onAsymptoteUnitChange?.(unit)
    } else {
      fitPaperWidth = false
      const scale = Math.max(2, Math.min(500, paper.scale * factor)), ratio = scale / paper.scale
      paper.center = { x: pointer.x + (paper.center.x - pointer.x) * ratio, y: pointer.y + (paper.center.y - pointer.y) * ratio }
      paper.scale = scale
    }
    previewFrame(); invalidate()
  }

  const disposePreviewInteraction = bindInteraction(canvas, previewView, invalidate, (point, additive) => {
    if (!insideCrop(point) || cropEdge(exportPreview!.settings.layout!.frame, previewCropView, point)) return
    const arrow = lineExtensionAt(point, previewView)
    if (arrow) { onSelect?.([arrow.graph.row], additive ? 'toggle' : 'replace'); return }
    const label = previewLabelAt(point)
    if (label?.row !== undefined) { onSelect?.([label.row], additive ? 'toggle' : 'replace'); return }
    const graphs = interactiveGraphs()
    const hit = hitTestPoints(context, previewView, graphs.map(graph => graph.equation), point, index => graphs[index].attributes, pointPriority(graphs))
    onSelect?.(hit === undefined ? [] : [graphs[hit].row], additive ? 'toggle' : 'replace')
  }, point => {
    if (!exportPreview) return
    previewHover = point
    invalidate()
  }, startPreviewDrag, () => !exportPreview || isInteractionBlocked(),
    () => true, undefined, undefined, undefined, undefined, () => true, () => true, zoomPreview)
  watchPixelRatio()
  resize()

  return {
    invalidate,
    beginAsymptote(settings: AsymptoteSettings) {
      disposeInteraction.cancel()
      if (!settings.layout) {
        const points = framingPoints(getGraphs()), xs = points.map(p => p.x), ys = points.map(p => p.y)
        const bounds = points.length ? { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) } : visibleBounds(view)
        settings.layout = { frame: { left: -7, right: 7, bottom: -5, top: 5 }, center: frameCenter(bounds) }
        settings.unitSizeCm = Math.max(0.000001, Math.min(initialUnitSize(view.scale),
          14 / (Math.max(2, bounds.right - bounds.left) * 1.25), 10 / (Math.max(2, bounds.top - bounds.bottom) * 1.25)))
      }
      const clipBounds = diagramBounds(settings), bounds = { left: -10000, right: 10000, bottom: -10000, top: 10000 }
      exportPreview = { view: { ...view, rotation: 0, center: { ...settings.layout.center } }, settings: structuredClone(settings) }
      paper = createPaperCamera(view); paperDimensions = { width: view.width, height: view.height }
      fitPaperWidth = settings.layout.paperScale === undefined && settings.layout.paperOffset === undefined
      if (settings.layout.paperScale) paper.scale = settings.layout.paperScale
      if (settings.layout.paperOffset) {
        paper.center.x += settings.layout.paperOffset.x; paper.center.y += settings.layout.paperOffset.y
      }
      previewFrame()
      canvas.parentElement?.classList.add('asymptote-preview')
      invalidate()
      return { scale: view.scale, bounds, clipBounds }
    },
    previewAsymptote(settings: AsymptoteSettings) {
      if (exportPreview) {
        exportPreview.settings = { ...structuredClone(settings), clipBounds: settings.clipBounds ?? exportPreview.settings.clipBounds }
        previewFrame()
      }
      invalidate()
    },
    asymptoteSettings(): AsymptoteSettings | undefined {
      if (!exportPreview) return
      const settings = structuredClone(exportPreview.settings)
      settings.layout!.paperScale = paper.scale
      settings.layout!.paperOffset = { x: paper.center.x - view.width / 2, y: paper.center.y - view.height / 2 - 12 }
      return settings
    },
    endAsymptote() {
      disposePreviewInteraction.cancel()
      previewHover = null
      cropHover(null)
      exportPreview = undefined; previewCanvas = undefined
      canvas.parentElement?.classList.remove('asymptote-preview')
      invalidate()
    },
    asymptoteLabels() {
      const frameView = exportPreview ? { ...exportPreview.view,
        decorations: exportDecorations(exportPreview.settings, exportPreview.view.scale) } : view
      const objects = exportPreview ? asymptoteObjects(getGraphs(), exportPreview.settings, frameView.scale) : getGraphs()
      return labelLayouts(context, frameView, objects, screenLabels(frameView), exportPreview ? previewLabelOptions() : options.labels).map(layout => ({
        id: labelId(layout.row, layout.key), text: layout.text,
      }))
    },
    asymptote(program?: AsymptoteScene['program']) {
      if (!exportPreview) throw new Error('Open the Asymptote wizard first.')
      const { view: frameView, settings } = exportPreview
      return asymptoteSource(context, { view: frameView, objects: getGraphs(), labels: screenLabels(frameView),
        points: options.namedPoints?.(), traces: traces.objects(), program,
        labelPlacements: options.asymptoteLabels?.placements() }, settings)
    },
    thumbnail: () => createThumbnail(canvas.ownerDocument, view, getGraphs(), options.images?.(),
      (ctx, frameView) => images.draw(ctx, frameView, options.images?.() ?? [])),
    get view(): ViewState { return { center: { ...view.center }, scale: view.scale, ...(view.rotation ? { rotation: view.rotation } : {}) } },
    objectAnchors() {
      const anchors = new Map<string, ScreenPoint>()
      for (const { row, labelKey, equation } of getGraphs()) {
        const anchor = equation.kind === 'angle' ? toScreen(equation.vertex, view) : labelAnchor(equation, view)
        if (anchor) anchors.set(labelId(row, labelKey), anchor)
      }
      for (const label of screenLabels(view, true)) {
        if (label.row !== undefined) anchors.set(labelId(label.row), label.anchor)
      }
      return anchors
    },
    labelPlacement(row: number, key = ''): LabelPlacement | undefined {
      return labelLayouts(context, view, getGraphs(), screenLabels(), options.labels).find(layout => layout.row === row && layout.key === key)?.placement
    },
    cancelDrag() { disposeInteraction.cancel(); disposePreviewInteraction.cancel() },
    flushView: disposeInteraction.flushView,
    fitAll() {
      const points = framingPoints(getGraphs(), options.images?.())
      this.setView(viewContainingPoints(points, view, view.width, view.height))
    },
    rotate(angle: number) {
      const rotation = ((view.rotation ?? 0) + angle) % (2 * Math.PI)
      this.setView({ ...this.view, rotation: Math.abs(Math.sin(rotation / 2)) < 1e-12 ? 0 : rotation })
    },
    setView(state: ViewState) { view.rotation = state.rotation; view.center = { ...state.center }; view.scale = state.scale; invalidate() },
    worldPoint(client: ScreenPoint): Point {
      const rect = canvas.getBoundingClientRect()
      return toWorld({ x: client.x - rect.left, y: client.y - rect.top }, view)
    },
    screenPoint(point: Point) {
      const screen = toScreen(point, exportPreview ? previewView : view)
      const rect = canvas.getBoundingClientRect()
      return { x: screen.x + rect.left, y: screen.y + rect.top }
    },
    dispose() {
      disposeInteraction()
      disposePreviewInteraction()
      exportPreview = undefined
      previewCanvas = undefined
      canvas.parentElement?.classList.remove('asymptote-preview')
      cropHover(null)
      traces.dispose()
      images.dispose()
      observer.disconnect()
      window.removeEventListener('resize', resize)
      fonts?.removeEventListener('loadingdone', invalidate)
      pixelRatioQuery.removeEventListener('change', onPixelRatioChange)
      cancelAnimationFrame(frame)
    },
  }
}
