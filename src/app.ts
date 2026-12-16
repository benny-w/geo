/*
 * Coordinates the document, history, editor, selection, appearance, and canvas.
 * startApp() wires components and returns cleanup; snapshot() captures document and
 * appearance state; present() refreshes the editor and schedules drawing.
 * Object callbacks start() open a move, move() updates it, and finish() commits or
 * rolls it back; source, visibility, and history callbacks update application state.
 */
import { createViewport, type SelectionMode } from './canvas/viewport'
import { createHistory } from './document/history'
import { reconcileLineInputs, type SourceEdit } from './document/input-history'
import { createDocument, type DocumentSnapshot, type PointMove, type SliderMove, type TranslationMove } from './document/model'
import type { ObjectRename, ObjectRenameConflict } from './document/renaming'
import { createEditor, type RowSelectionMode } from './ui/editor/index'
import { createSliders } from './ui/sliders/index'
import { createAttributes, type AttributeAnchor, type AttributeChange } from './ui/attributes/index'
import { createToolbar } from './ui/toolbar/index'
import { createCommandDialog } from './ui/toolbar/command'
import type { ObjectAttributes } from './presentation/attributes'
import { createAttributeStore } from './presentation/attribute-store'
import { attributeObject, attributeTargets, rowValue, type AttributeObject } from './presentation/objects'
import { formatDistance } from './utils/format-value'
import { labelId, type WorldLabel } from './canvas/rendering/labels'
import { createWorkspaceStorage, savedHistoryLimit, type WorkspaceSnapshot, type WorkspaceState } from './workspace-storage'
import { createNumberInput } from './ui/number-input/index'
import { createConstructionController } from './construction'
import { createAxesToggle, createViewActions } from './ui/view-controls/index'
import { lineDisplayGeometry, lineExtentAfterPointChanges, pointsOnLine, setOutermostPoints } from './presentation/line-extent'
import { extendedLineGeometry } from './canvas/rendering/line-arrows'
import { createConfigurationWizard, type ConfigurationDraft } from './ui/configuration/index'
import type { ProgramResult } from './language/types'
import { realAffinePoint } from './geometry/projective'
import { viewContainingPoints, type ScreenPoint } from './canvas/view'
import { keyboardDelta, nudgeWorldPoint } from './canvas/keyboard'
import { createRecentColors, type RecentColors } from './presentation/recent-colors'
import { captureClipboard, readClipboard } from './clipboard'
import { preparePaste } from './document/clipboard'
import { remapAttributes } from './presentation/clipboard'
import { createCanvasClipboard } from './ui/canvas-clipboard'
import { createCanvasMenu } from './ui/canvas-menu/index'
import { createAsymptoteWizard, type AsymptoteEditorSnapshot } from './ui/asymptote/index'
import { getSettings, subscribeSettings } from './settings/model'
import { isTextInput } from './settings/shortcuts'
import { sameAppearance } from './settings/presets'
import { appearancePresets, validateAppearance, type AppearanceSettings } from './presentation/appearance-defaults'
import { appearanceAttributes } from './settings/appearance'
import { createIdlePreparation } from './idle-preparation'
import { bindImageImport } from './ui/images/index'
import { createCanvasComments } from './ui/comments/index'

import { createInversionWizard } from './ui/inversion/index'
import { createMovingPointsWizard, degreeText } from './ui/moving-points/index'
import { createRenamingWizard, type RenamingObject } from './ui/renaming/index'
import { chooseInversionRadius, prepareInvertedDocument, invertedPointLabel, inversionPositions, invertedLineDisplay, invertedAttributes } from './presentation/inversion'
import { createLinkedInversion } from './document/inversion'

type AppSnapshot = WorkspaceSnapshot & { inversionDocument?: DocumentSnapshot; asymptoteEditor?: AsymptoteEditorSnapshot }

// Coordinates the document, history, editor, and canvas; presentation state stays here.
export interface AppPersistence {
  initial: WorkspaceState
  configurationDraft?: ConfigurationDraft
  save(state: WorkspaceState, thumbnail: string): void
  pending?(): void
  createProject?(state: WorkspaceState): Promise<void>
}
export interface AppSession {
  (): void
  flush(): void
  getAppearance(): { appearance: AppearanceSettings; presetId?: string }
  colorToolkit(): RecentColors
  setAppearance(value: AppearanceSettings, presetId?: string, allObjects?: boolean): boolean
  getConfigurationDraft(): ConfigurationDraft | undefined
}

export function startApp(root: HTMLElement, persistence?: AppPersistence): AppSession {
  const storage = createWorkspaceStorage(() => {
    viewport.flushView()
    return { ...construction.historySnapshot(), recentColors: recentColors.values, sliderPositions: sliders.getPositions(),
      history: savedProjectHistory(),
      ...(renamingFilters ? { renamingFilters } : {}),
      ...(asymptoteState ? { asymptote: { settings: viewport.asymptoteSettings() ?? asymptoteState.settings, attributes: asymptoteAttributes.snapshot() } } : {}) }
  }, persistence && {
    load: () => persistence.initial,
    pending: persistence.pending,
    save(state) {
      let thumbnail = ''
      try { thumbnail = viewport.thumbnail() } catch { /* A preview must not prevent saving. */ }
      persistence.save(state, thumbnail)
    },
  })
  const saved = storage.load()
  let renamingFilters = saved?.renamingFilters
  let asymptoteState = saved?.asymptote
  let appearance = { ...(saved ? saved.appearance ?? appearancePresets.Classic : getSettings().appearance) }
  let appearancePreset = saved?.appearancePreset
  const recentColors = createRecentColors(saved?.recentColors, () => storage.schedule(),
    [appearance.pointColor, appearance.curveColor, appearance.conicColor])
  const document = createDocument('', () => ({ ...getSettings().memory, renameReferences: getSettings().editor.renameReferences }))
  let idlePreparation: ReturnType<typeof createIdlePreparation> | undefined
  if (saved) document.restore(saved.document)
  let axesVisible = saved?.axesVisible ?? false
  let selectedRows = new Set<number>()
  let selectedImage: string | undefined
  let imageBefore: DocumentSnapshot | undefined
  let commentBefore: DocumentSnapshot | undefined
  let comments: ReturnType<typeof createCanvasComments> | undefined
  // Automatically selected construction outputs must allow the next construction.
  let constructionSelection: ReadonlySet<number> | undefined
  const constructionBlocked = () => !!inversionState || selectedRows.size > 1 && selectedRows !== constructionSelection
  let editorSelectionAnchor: number | undefined
  let editorSelectionSource = ''
  const attributes = createAttributeStore(target => appearanceAttributes(appearance, target, getSettings().labels[target.kind]))
  const asymptoteAttributes = createAttributeStore(undefined, { rememberNames: false })
  if (asymptoteState) asymptoteAttributes.restore(asymptoteState.attributes)
  let asymptoteAttributesSource = document.source
  if (saved) attributes.restore(saved.attributes)
  let drag: PointMove | TranslationMove | undefined
  let sliderDrag: SliderMove | undefined
  let sliderRow = 0
  let sliderBefore = 0
  let labelBefore: ReturnType<typeof attributes.snapshot> | undefined
  let history: ReturnType<typeof createHistory<AppSnapshot>>
  let asymptoteSession: { history: typeof history; initial: AppSnapshot } | undefined
  let wizard: ReturnType<typeof createConfigurationWizard> | undefined
  let asymptote: ReturnType<typeof createAsymptoteWizard> | undefined
  let movingPoints: ReturnType<typeof createMovingPointsWizard> | undefined
  let renaming: ReturnType<typeof createRenamingWizard> | undefined
  let renamingSource: string | undefined
  let movingPointsResult: ProgramResult | undefined
  let movingPointBadges = new Map<number, string>()
  let configurationResult: ProgramResult | undefined
  let configurations: DocumentSnapshot[] = []
  let inversionUI: ReturnType<typeof createInversionWizard>
  let inverseViewport: ReturnType<typeof createViewport> | undefined
  let inversionState: { name: string; radius: number; session: ReturnType<typeof createLinkedInversion>; result: ProgramResult; history: typeof history; initial: AppSnapshot } | undefined
  let inverseDrag: PointMove | TranslationMove | undefined
  let inverseBeforeSourceMove: DocumentSnapshot | undefined
  let inverseSourceBefore: DocumentSnapshot | undefined
  let inverseLabelBefore: ReturnType<typeof attributes.snapshot> | undefined
  let canvasMenu: ReturnType<typeof createCanvasMenu> | undefined
  let renameObjectRow: number | undefined
  let commandDialog: ReturnType<typeof createCommandDialog>
  const construction = createConstructionController(document, attributes, {
    snapshot,
    history: () => history,
    select(rows) { selectedRows = new Set(rows); constructionSelection = selectedRows },
    present,
    preserveLineEnds,
    focusCanvas() { canvas.focus({ preventScroll: true }) },
    cancelSliderDrag() { sliders.cancelDrag() },
    isBlocked: constructionBlocked,
    isNumberInputOpen: () => numberInput.isOpen,
    returnToSelect: () => getSettings().canvas.returnToSelect,
    openNumberInput(label, positive) {
      numberInput.open(label, positive)
    },
    closeNumberInput() { numberInput.close() },
    commandInput(state) {
      commandDialog?.render(state)
      toolbar.select(state ? `command:${state.command}` : construction.mode)
      viewport.invalidate()
      canvas.classList.toggle('construction-mode', construction.active)
    },
    commandError(message) { commandDialog?.error(message) },
    completed(row, command) {
      const graph = document.result.graphs.find(graph => graph.row === row)
      const message = command === 'Restrict' ? 'Restriction applied' :
        graph?.equation.kind === 'point' ? graph.name ? `Point ${graph.name} created` : 'Point created' : 'Construction complete'
      commandDialog?.confirm(message)
    },
    toolInput(state) {
      commandDialog?.renderTool(state)
      toolbar.select(state.mode)
      canvas.classList.toggle('construction-mode', construction.active)
    },
  })
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!
  const panel = root.querySelector<HTMLElement>('.equation-panel')!
  const viewport: ReturnType<typeof createViewport> = createViewport(canvas, () => {
    const constructionHighlights = construction.highlights
    const frames = new Map(document.placementCurves.map(curve => [curve.equation, curve.parameterization]))
    return document.result.graphs.filter(graph => !attributes.rows.get(graph.row)?.hidden)
      .map(graph => {
        const value = attributes.rows.get(graph.row)
        // A custom polygon label belongs to the region; edges keep their own names.
        const polygon = rowValue(document.result, graph.row)?.kind === 'polygon'
        const edge = polygon && graph.equation.kind !== 'region'
        const equation = value?.lineExtent?.mode === 'outermost' && graph.equation.kind === 'line' ?
          lineDisplayGeometry(graph.equation, value.lineExtent, pointsOnLine(document.result, graph.equation)) : graph.equation
        const displayed = equation.kind === 'line' || equation.kind === 'conic' ? invertedLineDisplay(equation, value?.lineExtent, document.result) : equation
        return { ...graph, constructionColors: constructionHighlights.get(graph.row), equation: displayed, sourceEquation: graph.equation, regionOutline: !polygon,
          degreeBadge: movingPointBadges.get(graph.row),
          parameterization: graph.equation.kind === 'line' || graph.equation.kind === 'conic' ? frames.get(graph.equation) : undefined,
          labelKey: edge ? `edge:${graph.name ?? ''}` : undefined, attributes: edge && value ? { ...value, label: undefined } : value }
      })
  }, selectObjects, () => selectedRows, {
    targets: () => document.translationTargets,
    isPointDraggable: row => !document.isPointLocked(row) && (document.result.editablePoints.has(row) || !!document.result.inversionHandles?.has(row)),
    start(rows, pointRow) {
      idlePreparation?.cancel()
      drag = document.beginTranslation(rows)
      if (drag) {
        inverseBeforeSourceMove = inversionState?.session.document.snapshot()
        history.replaceCurrent(snapshot())
        return 'translation'
      }
      const pointDrag = pointRow !== undefined && rows.length === 1 ? document.beginPointMove(pointRow) : undefined
      drag = pointDrag
      if (drag) { inverseBeforeSourceMove = inversionState?.session.document.snapshot(); history.replaceCurrent(snapshot()) }
      return pointDrag ? pointDrag.constrained ? 'constrained' : 'point' : undefined
    },
    move(point) {
      const previous = document.result
      if (drag?.move(point) && document.result !== previous) present()
    },
    finish(cancelled) {
      if (!drag) return
      if (cancelled) {
        drag.cancel()
        if (inverseBeforeSourceMove) inversionState?.session.restore(inverseBeforeSourceMove)
      } else history.record(snapshot())
      inverseBeforeSourceMove = undefined
      drag = undefined
      present()
    },
  }, () => sliders.isDragging || !!commentBefore, (includeUnlabeled = false) => [
    ...sliders.getLabels().map(label => ({ ...label, keepVisible: true,
      placement: label.row === undefined ? undefined : rowAttributes(label.row).labelPlacements?.[''] })),
    ...distanceLabels(includeUnlabeled),
  ], {
    isActive: () => !renaming?.isOpen && construction.active && !constructionBlocked(),
    curves: view => document.placementCurves.filter(curve => !attributes.rows.get(curve.row)?.hidden).map(curve => {
      const value = attributes.rows.get(curve.row)
      const extent = value?.lineExtent
      if (!extent || extent.mode === 'screen' || curve.equation.kind !== 'line') return curve
      const equation = lineDisplayGeometry(curve.equation, extent,
        pointsOnLine(document.result, curve.equation)) as typeof curve.equation
      return { ...curve, displayEquation: extendedLineGeometry(equation, view, value) }
    }),
    acceptObject: construction.accepts,
    reusePoints: () => construction.reusePoints,
    rawPointer: () => construction.rawPointer,
    preview: construction.preview,
    overlay: construction.overlay,
    cancel: construction.cancel,
    create: construction.place,
  }, { get labels() { return { fontSize: appearance.labelSize, outline: appearance.labelOutline } }, initialView: saved?.view, onViewChange: () => storage.schedule(),
    onRender(view) {
      comments?.render(document.comments, view, !inversionState)
      sliders.selectRows(selectedRows)
      if (view && renaming?.isOpen) renaming.layout(view, viewport.objectAnchors())
    },
    navigationOnly: () => !!renaming?.isOpen,
    images: () => document.images,
    selectedImage: () => selectedImage,
    selectImage(id) {
      selectedImage = id
      if (id) { selectedRows = new Set(); editor.selectRows([]); popup.close(); canvas.focus({ preventScroll: true }) }
      viewport.invalidate()
    },
    imageDragging: {
      start() { imageBefore = document.snapshot(); history.replaceCurrent(snapshot()) },
      move(id, placement) { document.placeImage(id, placement); viewport.invalidate() },
      finish(cancelled) {
        if (!imageBefore) return
        if (cancelled) document.restore(imageBefore)
        else history.record(snapshot())
        imageBefore = undefined
        present()
      },
    },
    namedPoints: () => [...document.result.variables].flatMap(([name, value]) => value.kind === 'point' ? [{ name, point: value.point }] : []),
    traceKeys: () => new Set([...document.result.traces].filter(([row]) => !attributes.rows.get(row)?.hidden).map(([, key]) => key)),
    onViewStart: beginViewChange, onViewFinish: finishViewChange, axesVisible: () => axesVisible,
    onContextMenu: openCanvasMenu,
    lineExtensionDragging: {
      start() { popup.close(); labelBefore = attributes.snapshot(); history.replaceCurrent(snapshot()) },
      move(row, lineExtent) {
        if (attributes.update(row, { ...rowAttributes(row), lineExtent })) refreshAttributeViews()
      },
      finish(cancelled) {
        if (!labelBefore) return
        if (cancelled) { attributes.restore(labelBefore); resolveAttributes() }
        else history.record(snapshot())
        labelBefore = undefined
        refreshAttributeViews()
      },
    },
    labelDragging: {
      start() {
        popup.close()
        canvas.focus({ preventScroll: true })
        labelBefore = attributes.snapshot()
        history.replaceCurrent(snapshot())
      },
      move(row, key, placement) {
        const current = rowAttributes(row)
        const line = rowValue(document.result, row)
        const lineLabelPosition = line?.kind === 'curve' && line.equation.kind === 'line' && !line.equation.inequality ?
          'parameter' as const : current.lineLabelPosition
        if (attributes.update(row, { ...current, lineLabelPosition, labelPlacements: { ...current.labelPlacements, [key]: placement } })) {
          refreshAttributeViews()
        }
      },
      finish(cancelled) {
        if (!labelBefore) return
        if (cancelled) { attributes.restore(labelBefore); resolveAttributes() }
        else history.record(snapshot())
        labelBefore = undefined
        refreshAttributeViews()
      },
    },
    onAsymptoteLayoutChange: (layout, bounds) => asymptote?.setLayout(layout, bounds),
    onAsymptoteUnitChange: unit => asymptote?.setUnitSize(unit),
    onAsymptoteAxesChange: axes => asymptote?.setAxes(axes),
    asymptoteLabels: {
      placements: () => Object.fromEntries([...asymptoteAttributes.rows].flatMap(([row, attributes]) =>
        Object.entries(attributes.labelPlacements ?? {}).map(([key, placement]) => [`${row}:${key}`, placement]))),
      move(row, key, placement) {
        const current = asymptoteAttributes.rows.get(row)
        if (!current) return
        const labelPlacements = { ...current.labelPlacements }
        if (placement) labelPlacements[key] = placement
        else delete labelPlacements[key]
        asymptoteAttributes.update(row, { ...current, labelPlacements })
        asymptote?.invalidate()
      },
    },
  })
  const sliders = createSliders(root.querySelector<HTMLElement>('.canvas-sliders')!, canvas, {
    isBlocked: () => !!asymptote?.isOpen || !!renaming?.isOpen,
    select(row, toggle) {
      cancelDrags()
      selectObjects([row], toggle ? 'toggle' : 'replace')
    },
    contextMenu(row, point) { openCanvasMenu(point, [row]) },
    change() { viewport.invalidate(); storage.schedule() },
    start(row) {
      idlePreparation?.cancel()
      construction.cancel()
      viewport.cancelDrag()
      sliderRow = row
      sliderBefore = document.result.sliderInputs.get(row)!
      sliderDrag = document.beginSliderMove(row)
      if (sliderDrag) { inverseBeforeSourceMove = inversionState?.session.document.snapshot(); history.replaceCurrent(snapshot()) }
      selectedRows = new Set([row])
      editor.selectRows([row])
    },
    move(value) {
      if (sliderDrag?.move(value)) present()
    },
    finish(cancelled) {
      if (!sliderDrag) return
      if (cancelled) {
        sliderDrag.cancel()
        if (inverseBeforeSourceMove) inversionState?.session.restore(inverseBeforeSourceMove)
      } else if (document.result.sliderInputs.get(sliderRow) !== sliderBefore) history.record(snapshot())
      inverseBeforeSourceMove = undefined
      sliderDrag = undefined
      present()
    },
  }, saved?.sliderPositions)

  function openCanvasMenu(point: ScreenPoint, rows: readonly number[]) {
    cancelDrags()
    construction.cancel()
    popup.close()
    if (rows.length && !rows.some(row => selectedRows.has(row))) selectObjects([...rows])
    const objects = [...selectedRows].filter(row => attributes.rows.has(row))
    const value = objects.length ? { ...rowAttributes(objects[0]), hidden: objects.every(row => rowAttributes(row).hidden) } : undefined
    const target = rows[0] ?? (objects.length === 1 ? objects[0] : undefined)
    const object = target === undefined ? undefined : attributeObject(document.result, target)
    renameObjectRow = !inversionState && object ? target : undefined
    canvasMenu?.open(point, value, renameObjectRow === undefined || !object ? undefined : objectRenameTarget(object), {
      deletable: !inversionState && selectedRows.size > 0,
      trace: !inversionState && !!object && ['point', 'curve'].includes(document.result.lineValues.get(object.row)?.kind ?? ''),
      tracing: target !== undefined && document.traceRows(target).size > 0, objectCount: objects.length,
      label: objects.some(row => !document.result.traces.has(row)),
      lockable: !inversionState && objects.some(row => document.isPointLockable(row)),
      locked: objects.filter(row => document.isPointLockable(row)).every(row => document.isPointLocked(row)) })
  }

  function beginViewChange() {
    idlePreparation?.cancel()
    construction.suspendHistory()
    history.replaceCurrent(construction.historySnapshot())
  }

  function finishViewChange(cancelled: boolean) {
    if (!cancelled) history.record(construction.historySnapshot())
    construction.resumeHistory()
    storage.schedule()
    idlePreparation?.schedule()
  }

  const axesToggle = createAxesToggle(root.querySelector<HTMLButtonElement>('.axes-toggle')!, axesVisible, () => {
    cancelDrags()
    if (asymptote?.isOpen) { asymptote.toggleAxes(); return }
    beginViewChange()
    axesVisible = !axesVisible
    axesToggle.setVisible(axesVisible)
    inverseViewport?.invalidate()
    asymptote?.invalidate()
    viewport.invalidate()
    finishViewChange(false)
  })

  const viewActions = createViewActions(root, {
    fit: () => changeView(() => viewport.fitAll()),
    rotate: angle => changeView(() => viewport.rotate(angle)),
  })

  function changeView(change: () => void) {
    if (asymptoteSession) return
    cancelDrags()
    beginViewChange()
    change()
    finishViewChange(false)
  }

  function selectObjects(rows: number[], selectionMode: SelectionMode = 'replace', includeSourceRows = false) {
    selectedImage = undefined
    construction.cancel()
    canvas.focus({ preventScroll: true })
    popup.close()
    canvasMenu?.close()
    if (!includeSourceRows) editorSelectionAnchor = undefined
    const valid = new Set(includeSourceRows ? document.source.split('\n').map((_, index) => index + 1) :
      [...document.result.graphs, ...document.result.sliders, ...document.result.measurements].map(object => object.row))
    const next = selectionMode === 'replace' ? new Set<number>() : new Set(selectedRows)
    for (const row of new Set(rows)) {
      if (!valid.has(row)) continue
      if (selectionMode === 'toggle' && next.has(row)) next.delete(row)
      else next.add(row)
    }
    selectedRows = next
    editor.selectRows([...selectedRows])
    viewport.invalidate()
    inverseViewport?.invalidate()
  }

  function selectedConstructionObjects() {
    // Set insertion order records selection order, including deselection/reselection.
    const objects = [...selectedRows].flatMap(row => document.result.graphs.filter(graph => graph.row === row))
    return [...selectedRows].every(row => objects.some(object => object.row === row)) ? objects : []
  }

  function selectEditorRow(row: number, selectionMode: RowSelectionMode) {
    cancelDrags()
    construction.cancel()
    const anchor = editorSelectionSource === document.source && selectedRows.size ? editorSelectionAnchor ?? row : row
    const rows = selectionMode === 'range' ?
      Array.from({ length: Math.abs(row - anchor) + 1 }, (_, index) => Math.min(row, anchor) + index) : [row]
    selectObjects(rows, selectionMode === 'toggle' ? 'toggle' : 'replace', true)
    editorSelectionAnchor = selectionMode === 'range' ? anchor : row
    editorSelectionSource = document.source
  }

  function cancelDrags() {
    comments?.cancelDrag()
    sliders.cancelDrag()
    viewport.cancelDrag()
    inverseViewport?.cancelDrag()
  }

  function restartConstruction() {
    cancelDrags()
    canvas.focus({ preventScroll: true })
    construction.restart()
    viewport.invalidate()
  }

  function exitConstruction() {
    cancelDrags()
    construction.cancel()
    construction.setMode('pointer')
    viewport.invalidate()
    canvas.focus({ preventScroll: true })
  }

  function undoConstruction() {
    cancelDrags()
    if (!construction.atFirstStep) { restartConstruction(); return }
    if (!construction.canUndoCompleted) { exitConstruction(); return }
    canvas.focus({ preventScroll: true })
    stepHistory(-1, true)
  }

  const numberInput = createNumberInput(root.querySelector<HTMLElement>('.number-input')!, value => {
    construction.setNumber(value)
    viewport.invalidate()
  }, value => {
    construction.completeNumber(value)
    canvas.focus({ preventScroll: true })
  }, restartConstruction, undoConstruction)

  commandDialog = createCommandDialog(root, {
    back() { cancelDrags(); construction.back(); viewport.invalidate() },
    restart: restartConstruction,
    undo: undoConstruction,
    restriction: construction.setRestrictionOptions,
    method: index => construction.changeCommandPlan(index),
    value(index, value) { construction.setCommandValue(index, value); viewport.invalidate() },
    submit: construction.advanceCommand,
    cancel: exitConstruction,
  })
  const toolbarElement = root.querySelector<HTMLElement>('.toolbar')!
  const toolbar = createToolbar(toolbarElement, (next, keyboard, persistent) => {
    renaming?.close()
    commandDialog?.clearFeedback()
    cancelDrags()
    construction.cancel()
    const created = next !== 'pointer' && construction.constructSelected(selectedConstructionObjects(), next)
    if (!created) {
      if (next !== 'pointer') { selectedRows = new Set(); editor.selectRows([]) }
      construction.setMode(next, persistent)
    }
    canvas.classList.toggle('construction-mode', construction.mode !== 'pointer')
    popup.close()
    viewport.invalidate()
    if (keyboard) canvas.focus({ preventScroll: true })
  }, (command, anchor, persistent) => {
    if (inversionState) return
    renaming?.close()
    commandDialog?.clearFeedback()
    cancelDrags(); construction.cancel(); popup.close()
    if (construction.constructSelected(selectedConstructionObjects(), { command })) return
    selectedRows = new Set(); editor.selectRows([])
    commandDialog?.open(anchor)
    canvas.focus({ preventScroll: true })
    construction.startCommand(command, undefined, persistent)
  }, runShortcutAction)

  const editor = createEditor(panel, (source, edit, historyGroup) => {
    if (inversionState) return
    cancelDrags()
    const prepared = construction.prepareSourceEdit(source, edit)
    construction.cancel()
    history.replaceCurrent(snapshot())
    const previousResult = document.result, previousSource = document.source
    attributes.reconcile(document.source, prepared.source, prepared.edit)
    asymptoteAttributes.reconcile(document.source, prepared.source, prepared.edit)
    asymptoteAttributesSource = prepared.source
    document.updateSource(prepared.source, prepared.edit, true)
    preserveLineEnds(previousResult, previousSource, prepared.edit)
    selectedRows = new Set()
    present()
    history.record(snapshot(), historyGroup)
  }, row => {
    popup.close()
    const current = rowAttributes(row)
    updateAttributes(row, { hidden: !current.hidden })
  }, stepHistory, openAttributes, selectEditorRow)

  function stepHistory(direction: -1 | 1, keepConstruction = false, keepCommentFocus = false) {
    const commentFocused = comments?.contains(panel.ownerDocument.activeElement)
    cancelDrags()
    if (!keepConstruction && construction.cancel()) return
    const state = history.step(direction)
    if (!state) return
    document.restore(state.document)
    if (inversionState && state.inversionDocument) inversionState.session.restore(state.inversionDocument)
    attributes.restore(state.attributes)
    if (asymptote?.isOpen && state.asymptoteEditor) asymptote.restore(state.asymptoteEditor)
    appearance = { ...state.appearance ?? saved?.appearance ?? appearancePresets.Classic }
    appearancePreset = state.appearancePreset
    viewport.setView(state.view)
    axesVisible = state.axesVisible
    axesToggle.setVisible(asymptote?.isOpen ? asymptote.axesVisible : axesVisible)
    selectedRows = new Set()
    selectedImage = undefined
    present()
    if (keepConstruction) construction.restart()
    if (commentFocused && !keepCommentFocus) canvas.focus({ preventScroll: true })
  }

  const popup = createAttributes(root.querySelector<HTMLElement>('.object-attributes')!, updateAttributeChanges, recentColors, canvas)
  const imageImport = bindImageImport(root, canvas, (source, name, width, height, position) => {
    if (inversionState) return
    cancelDrags()
    construction.reset()
    history.replaceCurrent(snapshot())
    const scale = viewport.view.scale
    const ratio = Math.min(1, 400 / width, 300 / height)
    selectedImage = document.insertImage(source, name, { center: position ?? viewport.view.center, width: width * ratio / scale, height: height * ratio / scale })
    selectedRows = new Set()
    popup.close()
    canvas.focus({ preventScroll: true })
    present()
    history.record(snapshot())
  }, client => viewport.worldPoint(client))
  comments = createCanvasComments(root.querySelector<HTMLElement>('.canvas-comments'), root.querySelector<HTMLButtonElement>('.comment-insert'),
    root.querySelector<HTMLElement>('.comment-color-popup')!, recentColors, {
    insert(position) {
      if (inversionState) return
      cancelDrags(); construction.reset(); popup.close()
      history.replaceCurrent(snapshot())
      const { center, scale } = viewport.view
      const id = document.insertComment(position ?? { x: center.x - 130 / scale, y: center.y + 80 / scale })
      selectedRows = new Set(); selectedImage = undefined
      present(); history.record(snapshot())
      return id
    },
    change(id, change, group) {
      if (inversionState) return
      cancelDrags(); construction.reset()
      history.replaceCurrent(snapshot())
      if (!document.updateComment(id, change)) return
      present(); history.record(snapshot(), group)
    },
    remove(id) {
      if (inversionState) return
      cancelDrags(); construction.reset()
      history.replaceCurrent(snapshot())
      if (!document.deleteComment(id)) return
      present(); history.record(snapshot())
    },
    startDrag() {
      cancelDrags(); construction.reset(); popup.close()
      selectedRows = new Set(); selectedImage = undefined; editor.selectRows([])
      commentBefore = document.snapshot(); history.replaceCurrent(snapshot())
    },
    updateDrag(id, change) { document.updateComment(id, change); viewport.invalidate() },
    finishDrag(cancelled) {
      if (!commentBefore) return
      if (cancelled) document.restore(commentBefore)
      else history.record(snapshot())
      commentBefore = undefined
      present()
    },
    history: direction => stepHistory(direction, false, true),
    worldPoint: client => viewport.worldPoint(client),
    focusCanvas: () => canvas.focus({ preventScroll: true }),
  }, canvas)
  const clipboard = createCanvasClipboard(canvas, {
    pasteImage: imageImport.importFile,
    capture() {
      cancelDrags()
      construction.cancel()
      const result = document.result
      const rows = [...selectedRows]
      const before = snapshot()
      const content = captureClipboard(before, result, selectedRows)
      return content && { ...content, cut() {
        const current = attributes.snapshot()
        if (result === document.result && rows.length === selectedRows.size && rows.every(row =>
          selectedRows.has(row) && current.byLine.get(row) === before.attributes.byLine.get(row))) deleteSelection()
      } }
    },
    paste(data, text) {
      if (inversionState) return
      const fragment = readClipboard(data, text)
      if (!fragment) { canvasMenu?.error('Clipboard does not contain a valid construction.'); return }
      cancelDrags()
      construction.reset()
      history.replaceCurrent(snapshot())
      const previousSource = document.source
      const pasted = preparePaste(document.snapshot(), fragment)
      attributes.reconcile(previousSource, pasted.document.source, { start: previousSource.length, end: previousSource.length })
      const appearance = attributes.snapshot()
      const byLine = new Map(appearance.byLine)
      for (const [row, value] of fragment.workspace.attributes.byLine) {
        const target = pasted.mapping.get(row)
        if (target) byLine.set(target, remapAttributes(value, pasted.names))
      }
      document.restore(pasted.document)
      attributes.restore({ named: appearance.named, byLine })
      selectedRows = new Set(pasted.rows)
      present()
      history.record(snapshot())
    },
    error: message => canvasMenu?.error(message),
    isActive: () => sliders.contains(panel.ownerDocument.activeElement) || (canvasMenu?.ownsClipboardFocus() ?? false),
  })
  const menu = root.querySelector<HTMLElement>('.canvas-menu')
  if (menu?.querySelector('.canvas-menu-paste')) {
    canvasMenu = createCanvasMenu(menu, canvas, recentColors, {
      copy: cut => clipboard.copy(cut), paste: clipboard.paste,
      remove: deleteSelection,
      lock(locked) { updateAttributeChanges([...selectedRows].map(row => ({ row, patch: { locked } }))) },
      trace() {
        const row = renameObjectRow
        const graph = document.result.graphs.find(graph => graph.row === row)
        if (row === undefined || !graph || inversionState || document.result.traces.has(row)) return
        const before = snapshot()
        const traces = document.traceRows(row)
        if (traces.size) {
          const removed = document.deleteRows(traces)
          attributes.deleteRows(removed)
          asymptoteAttributes.deleteRows(removed)
          asymptoteAttributesSource = document.source
          selectedRows = new Set([...selectedRows].filter(row => !removed.has(row))
            .map(row => row - [...removed].filter(before => before < row).length))
        } else {
          const reference = document.objectReference(row, graph.equation, graph.name)
          if (!reference) return
          attributes.reconcile(before.document.source, document.source)
          const source = document.source
          document.appendConstruction('Trace', [reference])
          attributes.reconcile(source, document.source)
        }
        history.replaceCurrent(before)
        present()
        history.record(snapshot())
      },
      rename(name, label) {
        const row = renameObjectRow
        const object = row === undefined ? undefined : attributeObject(document.result, row)
        if (row === undefined || !object || inversionState) return 'This object is no longer available.'
        const unchangedAutomatic = rowAttributes(row).label === undefined &&
          label === object.defaultLabel && name.trim() === object.name
        const text = !unchangedAutomatic && label?.trim() ? label : undefined
        return applyObjectRenames([{ row, name }], new Map([[row, { label: text }]]))
      },
      change: patch => updateAttributeRows([...selectedRows], patch),
      expand(anchor) {
        const row = [...selectedRows].find(row => attributes.rows.has(row))
        if (row !== undefined) openAttributes(row, anchor)
      },
    })
  }

  function applyObjectRenames(names: readonly ObjectRename[], labels: ReadonlyMap<number, Partial<ObjectAttributes>>,
    onConflict?: (conflict: ObjectRenameConflict) => void) {
    viewport.flushView()
    const before = snapshot()
    const rename = document.renameObjects(names, onConflict)
    if (typeof rename === 'string') return rename
    let changed = !!rename.changes.length
    if (changed) {
      asymptoteAttributesSource = document.source
      resolveAttributes()
      const polygonRows = new Set(rename.changes.flatMap(change => change.side ? [change.row] : []))
      for (const row of polygonRows) {
        for (const store of [attributes, asymptoteAttributes]) {
          const value = store.rows.get(row)
          if (value?.labelPlacements) store.update(row, remapAttributes(value, rename.replacements))
        }
      }
    }
    for (const [row, patch] of labels) {
      if (attributes.rows.has(row)) changed = attributes.update(row, { ...rowAttributes(row), ...patch }) || changed
    }
    if (!changed) return
    idlePreparation?.cancel()
    history.replaceCurrent(before)
    present()
    history.record(snapshot())
  }

  const renamingForm = root.querySelector<HTMLFormElement>('.renaming-wizard')
  const renamingToggle = root.querySelector<HTMLButtonElement>('.renaming-open')
  if (renamingForm?.querySelector('.renaming-objects') && renamingToggle) {
    renaming = createRenamingWizard(renamingForm, renamingToggle, canvas, {
      initialFilters: renamingFilters,
      saveFilters(filters) {
        renamingFilters = filters
        storage.schedule()
      },
      open() {
        if (inversionState || asymptote?.isOpen) return
        wizard?.close(); movingPoints?.close(false)
        cancelDrags(); construction.cancel(); popup.close(); canvasMenu?.close()
        idlePreparation?.cancel()
        renamingSource = document.source
        const entries: RenamingObject[] = []
        const sides = new Map<number, string[]>()
        for (const { row, name, equation } of document.result.graphs) {
          if (!name || equation.kind !== 'line' || rowValue(document.result, row)?.kind !== 'polygon') continue
          const names = sides.get(row)
          if (names) names.push(name)
          else sides.set(row, [name])
        }
        for (const { row, kind } of attributeTargets(document.result).sort((a, b) => a.row - b.row)) {
          const object = attributeObject(document.result, row)
          if (!object) continue
          for (const side of sides.get(row) ?? []) entries.push({ row, key: labelId(row, `edge:${side}`), name: side, side, type: 'curve' })
          const name = object.name ?? ''
          const style = rowAttributes(row)
          const text = style.label ?? (style.labelVisible && !style.hidden ? object.defaultLabel : '')
          const sliderCaption = object.type === 'Slider' && style.labelVisible && !style.hidden
          entries.push({ row, key: labelId(row), name, type: kind === 'polygon' ? 'region' : kind,
            ...(object.label && (sliderCaption || text.trim() && text !== name) ? { label: { text: style.label ?? '', automatic: object.defaultLabel } } : {}) })
        }
        return entries
      },
      apply(names, edits, onConflict) {
        if (renamingSource !== document.source) return 'The diagram changed. Reopen the renaming wizard.'
        const labels = new Map<number, Partial<ObjectAttributes>>()
        for (const { row, name, side } of names) {
          if (side) continue
          const object = attributeObject(document.result, row)
          const current = attributes.rows.get(row)?.label
          if (current && current === object?.name) {
            labels.set(row, { label: current === object.defaultLabel ? undefined : name.trim() })
          }
        }
        for (const { row, text } of edits) labels.set(row, { label: text.trim() ? text : undefined })
        return applyObjectRenames(names, labels, onConflict)
      },
      redraw() {
        viewport.invalidate()
        if (!renaming?.isOpen) idlePreparation?.schedule()
      },
    })
  }

  const wizardElement = root.querySelector<HTMLElement>('.configuration-wizard')
  const wizardToggle = root.querySelector<HTMLButtonElement>('.configuration-open')
  if (wizardElement?.querySelector('.configuration-conditions') && wizardToggle) {
    wizard = createConfigurationWizard(wizardElement, wizardToggle, {
      open() { renaming?.close(); movingPoints?.close(false); asymptote?.close(); cancelDrags(); construction.cancel(); popup.close() },
      pointReferences: () => document.result.graphs.flatMap(({ row, name, equation, trace }) => {
        if (trace || equation.kind !== 'point' || equation.point.cp && !realAffinePoint(equation.point.cp)) return []
        return [name ?? row]
      }),
      async search(source, searchOptions, cancelled, onProgress) {
        cancelDrags()
        construction.cancel()
        configurationResult = document.result
        const owner = configurationResult
        configurations = []
        let lastYield = 0
        const candidates = await document.configurations(source, {
          ...searchOptions,
          cancelled: () => cancelled() || owner !== document.result,
          onProgress(fraction) { if (!cancelled() && owner === document.result) onProgress(fraction) },
          async yieldControl() {
            if (Date.now() - lastYield < 12) return
            await new Promise<void>(resolve => setTimeout(resolve, 0))
            lastYield = Date.now()
          },
        })
        if (!cancelled() && owner === document.result) configurations = candidates
        return configurations.length
      },
      choose(index) {
        const candidate = configurations[index]
        if (!candidate || configurationResult !== document.result) return false
        cancelDrags()
        construction.cancel()
        history.replaceCurrent(snapshot())
        document.restore(candidate)
        configurationResult = document.result
        selectedRows = new Set()
        const points = [...document.result.lineValues.values()].flatMap(value => value.kind === 'point' ? [value.point] : [])
        const rect = canvas.getBoundingClientRect()
        viewport.setView(viewContainingPoints(points, viewport.view, rect.width, rect.height))
        present()
        history.record(snapshot())
        return true
      },
    }, persistence?.configurationDraft)
  }

  const movingPointsElement = root.querySelector<HTMLElement>('.moving-points-wizard')
  const movingPointsToggle = root.querySelector<HTMLButtonElement>('.moving-points-open')
  if (movingPointsElement?.querySelector('.moving-points-driver') && movingPointsToggle) {
    movingPoints = createMovingPointsWizard(movingPointsElement, movingPointsToggle, {
      open() {
        renaming?.close()
        asymptote?.close(); wizard?.close(); cancelDrags(); construction.cancel(); popup.close(); canvasMenu?.close()
        movingPointsResult = document.result
      },
      drivers: () => document.movingPointDrivers,
      selectedRows: () => [...selectedRows].map(row => document.result.editablePoints.get(row) ?? row),
      analyze: (row, degree) => document.analyzeMovingPoints(row, degree),
      select(row) { selectObjects([row]) },
      badges(entries) {
        movingPointBadges = new Map(entries.map(entry => [entry.row, degreeText(entry)]))
        viewport.invalidate()
      },
    })
  }

  const asymptoteElement = root.querySelector<HTMLElement>('.asymptote-wizard')
  const asymptoteToggle = root.querySelector<HTMLButtonElement>('.asymptote-open')
  const asymptoteBadge = root.querySelector<HTMLElement>('.asymptote-preview-badge')
  if (asymptoteElement?.querySelector('.asymptote-unitsize') && asymptoteToggle && asymptoteBadge) {
    asymptote = createAsymptoteWizard(asymptoteElement, asymptoteToggle, asymptoteBadge, {
      open(settings) {
        idlePreparation?.cancel()
        renaming?.close()
        cancelDrags(); construction.cancel(); popup.close(); canvasMenu?.close(); wizard?.close(); movingPoints?.close(false)
        const initial = snapshot()
        history.replaceCurrent(initial)
        asymptoteSession = { history, initial }
        history = createHistory(initial)
        if (settings.layout && asymptoteState?.settings.layout) {
          settings.layout.paperScale = asymptoteState.settings.layout.paperScale
          settings.layout.paperOffset = asymptoteState.settings.layout.paperOffset
        }
        toolbarElement.hidden = true
        const frame = viewport.beginAsymptote(settings)
        asymptoteState = { settings: viewport.asymptoteSettings()!, attributes: asymptoteAttributes.snapshot() }
        sliders.setSuspended(true)
        return frame
      },
      axesVisible: visible => axesToggle.setVisible(visible),
      preview: settings => viewport.previewAsymptote(settings),
      close() {
        cancelDrags(); construction.cancel()
        asymptoteState = { settings: viewport.asymptoteSettings()!, attributes: asymptoteAttributes.snapshot() }
        viewport.endAsymptote(); toolbarElement.hidden = false
        sliders.setSuspended(false); axesToggle.setVisible(axesVisible)
        if (asymptoteSession) {
          const changed = asymptoteConstructionChanged()
          history = asymptoteSession.history
          asymptoteSession = undefined
          if (changed) history.record(snapshot())
        }
        storage.schedule()
        idlePreparation?.schedule()
      },
      initial: asymptoteState?.settings,
      defaultAppearance: () => appearance,
      history: stepHistory,
      changed(before) {
        history.replaceCurrent({ ...snapshot(), asymptoteEditor: before })
        history.record(snapshot())
        storage.schedule()
      },
      labels: () => viewport.asymptoteLabels(),
      async source() {
        await canvas.ownerDocument.fonts?.ready
        return viewport.asymptote({ lines: document.programLines, result: document.result })
      },
    })
  }

  function refreshInversion() {
    if (!inversionState) return
    inversionState.session.refresh()
    inversionState.result = inversionState.session.result()
    inversionUI?.definitions(inversionState.session.document.source)
    inverseViewport?.invalidate()
  }

  inversionUI = createInversionWizard(root, {
    open(name) {
      const center = document.result.variables.get(name)
      if (center?.kind !== 'point') throw new Error('Enter the name of an existing point.')
      const radius = chooseInversionRadius(document.result, center.point)
      const transform = { center: center.point, power: radius * radius }
      const prepared = prepareInvertedDocument(document.snapshot(), document.result, name, radius, attributes.rows, true)
      renaming?.close(); movingPoints?.close(false); asymptote?.close(); wizard?.close(); cancelDrags(); construction.reset(); popup.close()
      const initial = snapshot()
      history.replaceCurrent(initial)
      const session = createLinkedInversion(document, prepared, name, radius)
      inversionState = { name, radius, session, result: session.result(), history, initial }
      history = createHistory(snapshot())
      selectedRows = new Set()
      const inverseCanvas = inversionUI!.canvas
      inverseViewport = createViewport(inverseCanvas, () => {
        if (!inversionState) return []
        const frames = new Map(inversionState.session.document.placementCurves.map(curve => [curve.equation, curve.parameterization]))
        return inversionState.result.graphs.filter(graph => graph.name === inversionState!.name || !attributes.rows.get(graph.row)?.hidden).map(graph => {
          const value = rowAttributes(graph.row)
          const point = graph.equation.kind === 'point'
          const marker = point && graph.name === inversionState!.name
          const edge = rowValue(document.result, graph.row)?.kind === 'polygon' && graph.equation.kind !== 'region'
          const label = edge ? undefined : marker ? inversionState!.name : point ? invertedPointLabel(value.label ?? graph.name, !!inversionUI?.starred && graph.name !== inversionState!.name) : value.label
          const equation = graph.equation.kind === 'line' || graph.equation.kind === 'conic' ?
            invertedLineDisplay(graph.equation, value.lineExtent, inversionState!.session.document.result) : graph.equation
          return { ...graph, equation, regionOutline: rowValue(document.result, graph.row)?.kind !== 'polygon',
            labelKey: edge ? `edge:${graph.name ?? ''}` : undefined,
            attributes: { ...value, inversionFullCircles: inversionUI?.fullCircles ?? false, label, ...(marker ? { hidden: false, labelVisible: true } : {}) },
            parameterization: graph.equation.kind === 'line' || graph.equation.kind === 'conic' ? frames.get(graph.equation) : undefined }
        })
      }, (rows, mode) => {
        selectObjects(rows, mode)
        inverseCanvas.focus({ preventScroll: true })
      }, () => selectedRows, {
        targets: () => inversionState?.session.translationTargets() ?? new Map(),
        isPointDraggable(row) {
          const session = inversionState?.session
          const pointRow = session?.pointRow(row)
          return pointRow !== undefined && !!session?.document.result.editablePoints.has(pointRow)
        },
        start(rows, pointRow) {
          if (!inversionState) return undefined
          idlePreparation?.cancel()
          const session = inversionState.session
          if (rows.length !== 1 || pointRow === undefined) {
            const targets = session.translationTargets()
            const origins = [...new Set(rows.flatMap(row => targets.get(row) ?? []))]
            inverseDrag = session.document.beginTranslation(origins)
            if (inverseDrag) {
              inverseSourceBefore = document.snapshot(); history.replaceCurrent(snapshot()); return 'translation'
            }
          }
          const row = pointRow === undefined ? undefined : session.pointRow(pointRow)
          const pointDrag = row === undefined ? undefined : session.document.beginPointMove(row)
          inverseDrag = pointDrag
          if (inverseDrag) { inverseSourceBefore = document.snapshot(); history.replaceCurrent(snapshot()) }
          return pointDrag ? pointDrag.constrained ? 'constrained' : 'point' : undefined
        },
        move(point) {
          const previous = session.document.result
          if (inverseDrag?.move(point) && session.document.result !== previous) {
            inversionState?.session.synchronize()
            present()
          }
        },
        finish(cancelled) {
          if (!inverseDrag) return
          if (cancelled) {
            inverseDrag.cancel()
            if (inverseSourceBefore) document.restore(inverseSourceBefore)
            if (inversionState) inversionState.session.restore(inversionState.session.document.snapshot())
          } else history.record(snapshot())
          inverseDrag = undefined; inverseSourceBefore = undefined
          present()
        },
      }, () => numberInput.isOpen, () => inversionState?.result.measurements.flatMap(measurement => {
        const style = rowAttributes(measurement.row)
        return style && !style.hidden && style.labelVisible ? [{ row: measurement.row, worldAnchor: measurement.anchor,
          text: `${style.label ? `${style.label} = ` : ''}${formatDistance(measurement.value, style.decimalPlaces)}`, color: style.color, placement: style.labelPlacements?.[''] }] : []
      }) ?? [], undefined, {
        get labels() { return { fontSize: appearance.labelSize, outline: appearance.labelOutline } },
        initialView: viewport.view,
        axesVisible: () => axesVisible,
        onContextMenu(point, rows) {
          cancelDrags(); popup.close()
          if (rows.length && !rows.some(row => selectedRows.has(row))) selectObjects([...rows])
          const row = [...selectedRows].find(row => attributes.rows.has(row))
          if (row !== undefined) canvasMenu?.open(point, rowAttributes(row), undefined, {
            label: !document.result.traces.has(row), objectCount: [...selectedRows].filter(row => attributes.rows.has(row)).length,
          })
        },
        labelDragging: {
          start() { popup.close(); inverseLabelBefore = attributes.snapshot(); history.replaceCurrent(snapshot()) },
          move(row, key, placement) {
            const current = rowAttributes(row)
            if (attributes.update(row, { ...current, labelPlacements: { ...current.labelPlacements, [key]: placement } })) {
              refreshAttributeViews()
            }
          },
          finish(cancelled) {
            if (!inverseLabelBefore) return
            if (cancelled) { attributes.restore(inverseLabelBefore); resolveAttributes() }
            else history.record(snapshot())
            inverseLabelBefore = undefined; present()
          },
        },
      })
      const rect = canvas.getBoundingClientRect()
      inverseViewport.setView(viewContainingPoints([center.point, ...inversionPositions(document.result, transform)],
        viewport.view, Math.max(160, rect.width / 2), Math.max(160, rect.height * 0.65)))
      refreshInversion()
    },
    close() {
      cancelDrags()
      inverseViewport?.dispose(); inverseViewport = undefined
      if (inversionState) {
        const changed = history.snapshot().index > 0
        history = inversionState.history
        inversionState = undefined
        if (changed) history.record(snapshot())
      }
      selectedRows = new Set()
      present()
    },
    labels() { refreshInversion() },
    curves() { inverseViewport?.cancelDrag(); refreshInversion() },
    async create() {
      if (!inversionState) return
      if (!persistence?.createProject) throw new Error('Project storage is unavailable.')
      cancelDrags()
      const session = inversionState.session, state = session.document.snapshot()
      const style = invertedAttributes(document.result, attributes.rows, session.outputs, state.source, inversionState.name,
        inversionUI?.starred ?? true, inversionUI?.fullCircles ?? false)
      await persistence.createProject({ ...snapshot(), document: state, attributes: style, view: inverseViewport!.view,
        sliderPositions: new Map(), recentColors: recentColors.values })
    },
  })

  let mousePosition: ScreenPoint | undefined

  function shortcutPosition(row: number): ScreenPoint {
    const value = rowValue(document.result, row)
    if (value?.kind === 'point') return viewport.screenPoint(value.point)
    const rect = canvas.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  }

  function shortcutAnchor(row: number): AttributeAnchor {
    return {
      getBoundingClientRect() {
        const { x, y } = shortcutPosition(row)
        return { left: x, right: x, top: y } as DOMRect
      },
      setAttribute() {}, contains: () => false,
      focus: () => canvas.focus({ preventScroll: true }),
    }
  }

  function runShortcutAction(id: string) {
    if (id === 'note') {
      const rect = canvas.getBoundingClientRect()
      const pointer = mousePosition ?? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      comments?.insert(viewport.worldPoint({
        x: Math.max(rect.left, Math.min(pointer.x, rect.left + rect.width)),
        y: Math.max(rect.top, Math.min(pointer.y, rect.top + rect.height)),
      }))
      return
    }
    const controls: Record<string, string> = {
      settings: '.settings-open', projects: '.projects-open', configuration: '.configuration-open',
      inversion: '.inversion-open', asymptote: '.asymptote-open', 'moving-points': '.moving-points-open', renaming: '.renaming-open',
      image: '.image-insert', fit: '.fit-all', axes: '.axes-toggle',
    }
    if (controls[id]) { root.querySelector<HTMLButtonElement>(controls[id])?.click(); return }
    const rows = [...selectedRows].filter(row => attributes.rows.has(row))
    const row = rows[0]
    if (row === undefined || inversionState) return
    const object = attributeObject(document.result, row)
    if (id === 'rename') {
      if (rows.length !== 1 || !object || !canvasMenu) return
      cancelDrags(); construction.cancel(); popup.close()
      renameObjectRow = row
      const position = shortcutPosition(row)
      canvasMenu.open({ x: position.x + 8, y: position.y }, rowAttributes(row), objectRenameTarget(object))
      root.querySelector<HTMLElement>('.canvas-menu')?.querySelector<HTMLButtonElement>('.canvas-menu-rename')?.click()
    } else if (id === 'attributes' || id === 'color') {
      openAttributes(row, shortcutAnchor(row))
      if (id === 'color') {
        root.querySelector<HTMLElement>('.object-attributes')?.querySelector<HTMLButtonElement>('.attributes-color-picker-toggle')?.click()
        root.querySelector<HTMLElement>('.object-attributes')?.querySelector<HTMLInputElement>('.attributes-custom-color')?.focus()
      }
    } else if (id === 'labels') {
      const targets = rows.filter(row => !document.result.traces.has(row))
      updateAttributeRows(targets, { labelVisible: !targets.every(row => rowAttributes(row).labelVisible) })
    } else if (id === 'visibility') {
      updateAttributeRows(rows, { hidden: !rows.every(row => rowAttributes(row).hidden) })
    } else if (id === 'extent') {
      const targets = rows.filter(row => attributeObject(document.result, row)?.linePoints !== undefined)
      const outermost = !targets.every(row => rowAttributes(row).lineExtent?.mode === 'outermost')
      updateAttributeChanges(targets.map(row => ({ row, patch: {
        lineExtent: setOutermostPoints(rowAttributes(row).lineExtent, outermost),
      } })))
    } else if (id === 'lock') {
      const targets = rows.filter(row => document.isPointLockable(row))
      const locked = !targets.every(row => document.isPointLocked(row))
      updateAttributeChanges(targets.map(row => ({ row, patch: { locked } })))
    }
  }

  function rowAttributes(row: number): ObjectAttributes {
    return attributes.rows.get(row)!
  }

  function objectRenameTarget(object: AttributeObject) {
    const name = object.name ?? ''
    const label = rowAttributes(object.row).label ?? object.defaultLabel
    const showLabel = object.type === 'Slider' ? !!label : label !== name
    return { name, label: showLabel ? label : undefined }
  }

  function updateAttributes(row: number, patch: Partial<ObjectAttributes>) {
    updateAttributeRows(selectedRows.has(row) ? [...selectedRows] : [row], patch)
  }

  function updateAttributeRows(targets: readonly number[], patch: Partial<ObjectAttributes>) {
    updateAttributeChanges(targets.map(row => ({ row, patch })))
  }

  function refreshAttributeViews() {
    asymptote?.invalidate()
    viewport.invalidate()
    inverseViewport?.invalidate()
    storage.schedule()
  }

  function updateAttributeChanges(changes: readonly AttributeChange[]) {
    cancelDrags()
    construction.cancel()
    const before = snapshot()
    let changed = false
    let locksChanged = false
    for (const { row: target, patch } of changes) {
      const { locked, ...appearancePatch } = patch
      if (locked !== undefined && document.setPointLocked(target, locked)) { changed = true; locksChanged = true }
      const current = attributes.rows.get(target)
      if (!current) continue
      const labelPlacements = patch.lineLabelPosition === 'parameter' ? {
        ...current.labelPlacements,
        '': viewport.labelPlacement(target) ?? { offset: { x: 4, y: -4 }, parameter: { kind: 'line' as const, value: 0 } },
      } : current.labelPlacements
      if (attributes.update(target, { ...current, labelPlacements, ...appearancePatch }, Object.keys(appearancePatch) as (keyof ObjectAttributes)[])) changed = true
    }
    if (!changed) return
    history.replaceCurrent(before)
    if (locksChanged) { resolveAttributes(); editor.render(document.result, attributes.rows) }
    editor.setAttributes(attributes.rows)
    editor.selectRows([...selectedRows])
    sliders.render(document.sliders.map(slider => ({ ...slider, attributes: rowAttributes(slider.row) })))
    refreshInversion()
    history.record(snapshot())
    refreshAttributeViews()
  }

  function distanceLabels(includeUnlabeled = false): WorldLabel[] {
    return document.result.measurements.flatMap(measurement => {
      const value = rowAttributes(measurement.row)
      if (value.hidden || !includeUnlabeled && !value.labelVisible) return []
      const name = value.label
      return [{ text: `${name ? `${name} = ` : ''}${formatDistance(measurement.value, value.decimalPlaces)}`,
        worldAnchor: measurement.anchor, centered: true, offset: 8, color: value.color,
        row: measurement.row, placement: value.labelPlacements?.[''] }]
    })
  }

  function openAttributes(row: number, anchor: AttributeAnchor) {
    cancelDrags()
    construction.cancel()
    const object = attributeObject(document.result, row)
    if (!object) return
    if (!selectedRows.has(row)) selectObjects([row])
    canvasMenu?.close()
    const objects = [...selectedRows].map(row => attributeObject(document.result, row)).filter((object): object is AttributeObject => !!object)
    popup.open(objects.map(object => ({ object, attributes: rowAttributes(object.row) })), row, anchor)
  }

  function snapshot(): AppSnapshot {
    return { ...(asymptote?.isOpen ? { asymptoteEditor: asymptote.snapshot() } : {}), document: document.snapshot(), ...(inversionState ? { inversionDocument: inversionState.session.document.snapshot() } : {}), attributes: attributes.snapshot(), view: viewport.view, axesVisible, appearance: { ...appearance },
      ...(appearancePreset ? { appearancePreset } : {}) }
  }

  function asymptoteConstructionChanged() {
    const { asymptoteEditor: _editor, ...current } = snapshot()
    const serialize = (value: unknown) => JSON.stringify(value, (_key, item) => item instanceof Map ? [...item] : item)
    return serialize(current) !== serialize(asymptoteSession?.initial)
  }

  function savedProjectHistory() {
    if (inversionState) {
      const persisted = createHistory(inversionState.initial, inversionState.history.snapshot())
      if (history.snapshot().index > 0) persisted.record(snapshot())
      return persisted.snapshot(savedHistoryLimit)
    }
    if (!asymptoteSession) return history.snapshot(savedHistoryLimit, construction.provisionalSteps)
    const persisted = createHistory(asymptoteSession.initial, asymptoteSession.history.snapshot())
    if (asymptoteConstructionChanged()) persisted.record(construction.historySnapshot())
    return persisted.snapshot(savedHistoryLimit)
  }

  const events = new AbortController()
  const trackMouse = (event: PointerEvent) => { mousePosition = { x: event.clientX, y: event.clientY } }
  panel.ownerDocument.addEventListener('pointermove', trackMouse, { signal: events.signal, capture: true })
  panel.ownerDocument.addEventListener('pointerdown', trackMouse, { signal: events.signal, capture: true })
  panel.querySelector('textarea')!.addEventListener('focus', () => {
    if (!getSettings().editor.selectOnFocus || !construction.active || inversionState) return
    cancelDrags()
    construction.cancel()
    construction.setMode('pointer')
    popup.close()
    viewport.invalidate()
  }, { signal: events.signal })

  panel.addEventListener('pointerdown', event => {
    const target = event.target as Node
    const input = panel.querySelector('textarea')!
    const scroller = panel.querySelector('.editor-input-scroll')!
    const results = panel.querySelector('.editor-result-lines')!
    if (target !== panel && target !== input && !scroller.contains(target) && !results.contains(target)) return
    cancelDrags()
    construction.cancel()
    popup.close()
    if (selectedRows.size) {
      selectedRows = new Set()
      editor.selectRows([])
      viewport.invalidate()
    }
  }, { signal: events.signal, capture: true })
  panel.ownerDocument.addEventListener('keydown', event => {
    const focused = panel.ownerDocument.activeElement
    if (renaming?.isOpen && !event.defaultPrevented && !event.isComposing && event.key === 'Escape' &&
      (focused === canvas || renamingForm?.contains(focused))) {
      event.preventDefault()
      renaming.cancel()
      return
    }
    if (!event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey &&
      selectedImage && panel.ownerDocument.activeElement === canvas && ['Delete', 'Backspace', 'Escape'].includes(event.key)) {
      event.preventDefault()
      cancelDrags()
      if (event.key !== 'Escape') {
        history.replaceCurrent(snapshot())
        document.deleteImage(selectedImage)
        history.record(snapshot())
      }
      selectedImage = undefined
      present()
      return
    }
    const inverseFocused = !!inversionUI && focused === inversionUI.canvas
    const sliderFocused = sliders.contains(focused)
    const canvasFocused = focused === canvas || inverseFocused || sliderFocused ||
      !!comments?.contains(focused) && !isTextInput(focused)
    if (!event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey &&
      event.key === 'Escape' && canvasFocused && sliders.isDragging) {
      event.preventDefault()
      cancelDrags()
      return
    }
    if (!event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey &&
      event.key === 'Escape' && construction.active &&
      (focused === canvas || focused === panel.querySelector('textarea') ||
        root.querySelector<HTMLElement>('.toolbar')!.contains(focused) && !isTextInput(focused))) {
      event.preventDefault()
      if (!construction.atFirstStep) { restartConstruction(); return }
      exitConstruction()
      return
    }
    if (!event.defaultPrevented && !event.isComposing && !event.altKey && !event.shiftKey &&
      (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && construction.active &&
      (focused === canvas || root.querySelector<HTMLElement>('.toolbar')!.contains(focused) && !isTextInput(focused))) {
      event.preventDefault()
      undoConstruction()
      return
    }
    if (!event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey &&
      canvasFocused && !sliderFocused && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) &&
      selectedRows.size === 1 && !construction.active) {
      if (nudgePoint(event.key, event.shiftKey, inverseFocused)) event.preventDefault()
      return
    }
    if (!event.defaultPrevented && !event.isComposing && (event.ctrlKey || event.metaKey) && !event.altKey &&
      canvasFocused &&
      ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault()
      stepHistory(event.key.toLowerCase() === 'y' || event.shiftKey ? 1 : -1)
      return
    }
    if (!event.defaultPrevented && !event.isComposing && (event.ctrlKey || event.metaKey) && !event.altKey &&
      !event.shiftKey && event.key.toLowerCase() === 'a' && canvasFocused) {
      event.preventDefault()
      cancelDrags()
      construction.cancel()
      const result = inverseFocused ? inversionState!.result : document.result
      selectObjects([...result.graphs, ...result.sliders, ...result.measurements]
        .filter(object => !attributes.rows.get(object.row)?.hidden).map(object => object.row))
      if (inverseFocused) inversionUI?.canvas.focus({ preventScroll: true })
      return
    }
    if (panel.ownerDocument.activeElement === canvas && construction.pending && !event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey &&
      (event.key === 'Escape' || event.key === 'Backspace' || event.key === 'Delete')) {
      event.preventDefault()
      cancelDrags()
      construction.cancel()
      return
    }
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
      (event.key !== 'Delete' && event.key !== 'Backspace') || !selectedRows.size ||
      !(focused === canvas || sliderFocused)) return
    event.preventDefault()
    deleteSelection()
  }, { signal: events.signal })

  function nudgePoint(key: string, fine: boolean, inverseCanvas: boolean): boolean {
    cancelDrags()
    const row = [...selectedRows][0]
    const inverse = inverseCanvas ? inversionState?.session : undefined
    const point = (inverse ? inversionState!.result : document.result).lineValues.get(row)
    if (point?.kind !== 'point') return false
    const moveRow = inverse ? inverse.pointRow(row) : row
    const move = moveRow === undefined ? undefined : (inverse?.document ?? document).beginPointMove(moveRow)
    if (!move) return false
    idlePreparation?.cancel()
    history.replaceCurrent(snapshot())
    const nudgeView = (inverse ? inverseViewport! : viewport).view
    const moved = move.move(nudgeWorldPoint(point.point, nudgeView, keyboardDelta(key, fine)!))
    if (!moved) { move.cancel(); return true }
    inverse?.synchronize()
    present()
    history.record(snapshot())
    return true
  }

  function deleteSelection() {
    if (inversionState) return
    if (!selectedRows.size) return
    cancelDrags()
    construction.reset()
    history.replaceCurrent(snapshot())
    const before = document.result
    const previousSource = document.source
    const removed = document.deleteRows(selectedRows)
    attributes.deleteRows(removed)
    asymptoteAttributes.deleteRows(removed)
    asymptoteAttributesSource = document.source
    preserveLineEnds(before, previousSource, undefined, removed)
    selectedRows = new Set()
    present()
    history.record(snapshot())
  }

  function reconcileAsymptoteAttributes() {
    if (asymptoteAttributesSource === document.source) return
    const before = asymptoteAttributesSource.split('\n'), after = document.source.split('\n')
    if (before.length === after.length) {
      // A prepared group move or its undo changes several coordinates at once.
      // Reconcile each changed row so intervening definitions keep their labels.
      for (const [index, text] of after.entries()) {
        if (before[index] === text) continue
        const previous = before.join('\n')
        before[index] = text
        asymptoteAttributes.reconcile(previous, before.join('\n'))
      }
    } else asymptoteAttributes.reconcile(asymptoteAttributesSource, document.source)
    asymptoteAttributesSource = document.source
  }

  function preserveLineEnds(before: ProgramResult, previousSource: string, edit?: SourceEdit, removed?: ReadonlySet<number>) {
    resolveAttributes()
    const previousRows = previousSource.split('\n')
    const rows = reconcileLineInputs(previousRows, document.source.split('\n'),
      new Map(previousRows.map((_, index) => [index + 1, index + 1])), edit)
    const surviving = removed ? new Map(previousRows.flatMap((_, index) => removed.has(index + 1) ? [] :
      [[index + 1, index + 1 - [...removed].filter(row => row <= index).length]])) :
      new Map([...rows].map(([row, previous]) => [previous, row]))
    for (const graph of before.graphs) {
      const row = surviving.get(graph.row)
      if (row === undefined) continue
      const value = attributes.rows.get(row)
      if (graph.equation.kind !== 'line' || value?.lineExtent?.mode !== 'outermost') continue
      const current = document.result.graphs.find(current => current.row === row && current.equation.kind === 'line')
      if (!current || current.equation.kind !== 'line') continue
      const previousPoints = pointsOnLine(before, graph.equation).map(point => {
        if (!point.reference.startsWith('row:')) return point
        const next = surviving.get(Number(point.reference.slice(4)))
        return { ...point, reference: next === undefined ? `deleted:${point.reference}` : `row:${next}` }
      })
      const lineExtent = lineExtentAfterPointChanges(current.equation, value.lineExtent,
        previousPoints, pointsOnLine(document.result, current.equation), 14 / viewport.view.scale)
      if (lineExtent !== value.lineExtent) attributes.update(row, { ...value, lineExtent })
    }
  }

  function resolveAttributes() {
    reconcileAsymptoteAttributes()
    const objects = attributeTargets(document.result)
    attributes.resolve(objects)
    asymptoteAttributes.resolve(objects)
  }

  function present() {
    if (renaming?.isOpen && renamingSource !== document.source) renaming.close()
    if (movingPointsResult !== document.result) {
      movingPointsResult = document.result
      movingPoints?.invalidate()
    }
    if (configurationResult && configurationResult !== document.result) {
      wizard?.invalidate()
      configurations = []
      configurationResult = undefined
    }
    wizard?.refreshPoints()
    popup.close()
    canvasMenu?.close()
    refreshInversion()
    resolveAttributes()
    asymptote?.invalidate()
    editor.setSource(document.source)
    editor.render(document.result, attributes.rows)
    editor.selectRows([...selectedRows])
    sliders.render(document.sliders.map(slider => ({ ...slider, attributes: rowAttributes(slider.row) })))
    viewport.invalidate()
    storage.schedule()
    idlePreparation?.schedule()
  }

  if (!saved) document.updateSource(editor.source)
  resolveAttributes()
  history = createHistory(snapshot(), saved?.history)
  idlePreparation = createIdlePreparation(panel.ownerDocument, () => document.result, () => document.prepareRestrictions(),
    () => !!drag || !!sliderDrag || !!labelBefore || construction.active ||
      !!renaming?.isOpen || !!asymptote?.isOpen || !!wizardElement && !wizardElement.hidden, () => {
      // A recovered solution is part of the edit that requested the restriction.
      present()
      history.replaceCurrent(snapshot())
    })
  present()
  const unsubscribeSettings = subscribeSettings((next, previous) => {
    cancelDrags()
    construction.cancel()
    if (next.editor.bracketPreview !== previous.editor.bracketPreview ||
      next.editor.requireClosedRestrict !== previous.editor.requireClosedRestrict ||
      JSON.stringify(next.aliases) !== JSON.stringify(previous.aliases) ||
      JSON.stringify(next.disabledBuiltinAliases) !== JSON.stringify(previous.disabledBuiltinAliases)) {
      document.updateSource(document.source)
      present()
      history.replaceCurrent(snapshot())
    } else if (JSON.stringify(next.labels) !== JSON.stringify(previous.labels)) {
      attributes.rebaseDefaults()
      present()
      history.replaceCurrent(snapshot())
    } else { viewport.invalidate(); inverseViewport?.invalidate() }
    editor.refreshSuggestions()
  })
  function setAppearance(value: AppearanceSettings, presetId?: string, allObjects = false): boolean {
    const next = validateAppearance(value)
    if (!next || !allObjects && sameAppearance(appearance, next) && presetId === appearancePreset) return false
    cancelDrags(); construction.cancel()
    history.replaceCurrent(snapshot())
    appearance = next
    appearancePreset = presetId
    recentColors.include([next.pointColor, next.curveColor, next.conicColor])
    if (allObjects) attributes.applyStyle(target => appearanceAttributes(next, target, getSettings().labels[target.kind]))
    else attributes.rebaseDefaults()
    present()
    history.record(snapshot())
    return true
  }
  function dispose() {
    unsubscribeSettings()
    idlePreparation?.dispose()
    events.abort()
    clipboard.dispose()
    imageImport.dispose()
    canvasMenu?.dispose()
    wizard?.dispose()
    movingPoints?.dispose()
    renaming?.dispose()
    asymptote?.dispose()
    inversionUI?.dispose()
    cancelDrags()
    construction.cancel()
    comments?.dispose()
    storage.dispose()
    toolbar.dispose()
    commandDialog?.dispose()
    axesToggle.dispose()
    viewActions.dispose()
    numberInput.dispose()
    canvas.classList.remove('construction-mode')
    popup.dispose()
    sliders.dispose()
    viewport.dispose()
    editor.dispose()
  }
  return Object.assign(dispose, {
    getAppearance() { return { appearance: { ...appearance }, presetId: appearancePreset } },
    colorToolkit() { return recentColors },
    setAppearance,
    getConfigurationDraft: () => wizard?.getDraft(),
    flush() { cancelDrags(); storage.flush() },
  })
}
