/* Coordinates tool construction sessions, provisional edits, previews, and undo grouping. */
import type { createDocument, DocumentSnapshot } from './document/model'
import type { createHistory } from './document/history'
import { removeEditedRows, type SourceEdit } from './document/input-history'
import { selectedToolInputs, selectedCommandInputs } from './construction-selection'
import type { DisplayedGraph, ProgramResult } from './language/types'
import type { PointPlacement } from './document/point-placement'
import type { Geometry, Point } from './geometry/types'
import { polygonDirection } from './geometry/regular-polygons'
import { restrictionArguments, restrictionComparisons } from './restriction-tools'
import type { createAttributeStore, AttributeSnapshot } from './presentation/attribute-store'
import { acceptsToolInput, constructionInputColor, automaticCommandPlans, commandPickValues, commandPlans, constructionTools, pointOnlyToolInput, toolArguments, toolInputCount, validCommandNumber, type CommandInputState, type ToolInputState, type ToolMode } from './construction-tools'

export interface ConstructionSnapshot { document: DocumentSnapshot; attributes: AttributeSnapshot }
interface ConstructionStep {
  snapshot: ConstructionSnapshot
  start?: ConstructionSnapshot
  references: string[]
  geometry: Geometry[]
  createdPoints: number[]
  picks: { reference: string; geometry: Geometry }[]
  command?: CommandInputState
  confirmed: number[]
  selection: number[]
  rows: number[]
}

function copyCommand(state: CommandInputState | undefined): CommandInputState | undefined {
  return state && { ...state, values: state.values.map(values => [...values]), candidates: state.candidates && [...state.candidates],
    restriction: state.restriction && { ...state.restriction } }
}
interface ConstructionHost<T extends ConstructionSnapshot> {
  snapshot(): T
  history(): ReturnType<typeof createHistory<T>>
  select(rows: number[]): void
  present(): void
  preserveLineEnds?(before: ProgramResult, source: string): void
  focusCanvas(): void
  cancelSliderDrag(): void
  isBlocked(): boolean
  isNumberInputOpen(): boolean
  returnToSelect?(): boolean
  openNumberInput(label: string, positive: boolean): void
  closeNumberInput(): void
  commandInput?(state: CommandInputState | undefined): void
  commandError?(message: string): void
  toolInput?(state: ToolInputState): void
  completed?(row: number, command?: string): void
}

export function createConstructionController<T extends ConstructionSnapshot>(document: ReturnType<typeof createDocument>, attributes: ReturnType<typeof createAttributeStore>, host: ConstructionHost<T>) {
  let mode: ToolMode = 'pointer'
  let persistent = true
  let constructionReferences: string[] = []
  let constructionGeometry: Geometry[] = []
  let numericValue: number | undefined
  let createdPointRows: number[] = []
  let constructionStart: T | undefined
  let constructionSteps = 0
  let commandState: CommandInputState | undefined
  let commandChoice: { command: string; plan?: number } | undefined
  let commandPicks: { reference: string; geometry: Geometry }[] = []
  let confirmed = new Set<number>()
  let restrictionTarget: ConstructionStep | undefined
  let backSteps: ConstructionStep[] = []
  let selection: number[] = []
  let inputRows: number[] = []
  let completed: { snapshot: T; mode: ToolMode; command: typeof commandChoice } | undefined

  function select(rows: number[]) { selection = rows; host.select(rows) }

  function captureStep(): ConstructionStep {
    return { snapshot: host.snapshot(), start: constructionStart, references: [...constructionReferences], geometry: [...constructionGeometry],
      createdPoints: [...createdPointRows], picks: [...commandPicks], command: copyCommand(commandState), confirmed: [...confirmed], selection: [...selection], rows: [...inputRows] }
  }

  function restoreStep(step: ConstructionStep) {
    suspendHistory()
    document.restore(step.snapshot.document)
    attributes.restore(step.snapshot.attributes)
    constructionStart = step.start ? { ...host.snapshot(), document: step.start.document, attributes: step.start.attributes } : undefined
    constructionReferences = [...step.references]
    constructionGeometry = [...step.geometry]
    createdPointRows = [...step.createdPoints]
    commandPicks = [...step.picks]
    commandState = copyCommand(step.command)
    confirmed = new Set(step.confirmed)
    if (!constructionReferences.length) restrictionTarget = undefined
    numericValue = undefined
    host.closeNumberInput()
    inputRows = [...step.rows]
    select([...step.selection])
    host.present()
    if (constructionStart && document.source !== constructionStart.document.source) {
      host.history().record(host.snapshot())
      constructionSteps = 1
    }
  }

  function back() {
    const step = backSteps.pop()
    if (!step) return
    restoreStep(step)
    host.focusCanvas()
    if (commandState) updateCommand()
    else notifyTool()
  }

  function choosingDirection(): boolean {
    return commandState?.plans[commandState.plan].fields[commandState.active]?.kind === 'side'
  }

  function directionValues(point: Point): string[][] | undefined {
    const [a, b] = commandPicks
    if (!a || !b) return
    const first = document.getPoint(a.reference), second = document.getPoint(b.reference)
    if (!first || !second) return
    const direction = polygonDirection(first, second, point)
    if (!direction) return
    return commandState!.values.map((values, index) => index === commandState!.active ? [String(direction)] : values)
  }

  function previewDirection(point: Point): Geometry[] {
    const values = directionValues(point)
    if (!values) return []
    const state = commandState!, plan = state.plans[state.plan]
    const preview = document.previewCommand(state.command, plan.arguments(values))
    const region = preview.find(geometry => geometry.kind === 'region')
    if (!region || region.kind !== 'region') return []
    // The centered polygon has the same footprint in both directions; mark
    // its next vertex to make the chosen vertex order visible on hover.
    const vertices = state.command === 'RegularPolygonByCenter' ? [region.points[1]] : region.points.slice(2)
    return [...preview, ...vertices.map(point => ({ kind: 'point' as const, point }))]
  }

  function notifyTool() { host.toolInput?.({ mode, inputs: constructionGeometry, number: host.isNumberInputOpen(), canBack: !!backSteps.length }) }

  function resetConstruction() {
    completed = undefined
    commandState = undefined
    commandChoice = undefined
    commandPicks = []
    confirmed.clear()
    restrictionTarget = undefined
    backSteps = []
    selection = []
    inputRows = []
    host.closeNumberInput()
    numericValue = undefined
    constructionGeometry = []
    constructionReferences = []
    createdPointRows = []
    constructionStart = undefined
    constructionSteps = 0
    host.commandInput?.(undefined)
    notifyTool()
  }

  function cancelConstruction() {
    completed = undefined
    if (!constructionReferences.length && !commandState) return false
    const removePoints = createdPointRows.length > 0 || !!commandState && !!constructionStart && document.source !== constructionStart.document.source
    if (removePoints && constructionStart) {
      for (let i = 0; i < constructionSteps; i++) host.history().discardCurrent()
      document.restore(constructionStart.document)
      attributes.restore(constructionStart.attributes)
    }
    resetConstruction()
    select([])
    host.present()
    return removePoints
  }

  function restart() {
    completed = undefined
    const command = commandChoice
    if (!constructionReferences.length && !commandState) resetConstruction()
    else cancelConstruction()
    if (command) initializeCommand(command.command, command.plan)
  }

  // View history uses the committed document while a construction is provisional.
  function historySnapshot(): T {
    const current = host.snapshot()
    return constructionStart ? { ...current, document: constructionStart.document, attributes: constructionStart.attributes } : current
  }

  function suspendHistory() {
    for (let i = 0; i < constructionSteps; i++) host.history().discardCurrent()
    constructionSteps = 0
  }

  function resumeHistory() {
    if (!constructionStart) return
    constructionStart = historySnapshot()
    if (document.source !== constructionStart.document.source) {
      host.history().record(host.snapshot())
      constructionSteps = 1
    }
  }

  function completeConstruction(row: number, fromSelection = false) {
    const tool = mode
    const repeat = !fromSelection && persistent && !host.returnToSelect?.()
    const command = commandChoice
    select([...createdPointRows, row])
    // Replace provisional vertex edits with one step from before construction.
    for (let i = 0; i < constructionSteps; i++) host.history().discardCurrent()
    if (constructionStart) host.history().replaceCurrent(constructionStart)
    if (!repeat) mode = 'pointer'
    resetConstruction()
    host.present()
    const snapshot = host.snapshot()
    host.history().record(snapshot)
    host.focusCanvas()
    if (repeat && command) initializeCommand(command.command, command.plan)
    completed = { snapshot, mode: tool, command }
    if (!fromSelection && (document.result.lineValues.has(row) || command?.command === 'Restrict')) host.completed?.(row, command?.command)
  }

  // Reconcile each source operation separately so naming a point and appending a
  // line cannot discard the appearance history of rows between the two edits.
  function editDocument<T>(change: () => T): T {
    const source = document.source
    const before = document.result
    const result = change()
    if (source !== document.source) {
      attributes.reconcileConstruction(source, document.source)
      const previousRows = source.split('\n')
      const nextRows = document.source.split('\n')
      // Tool-created points start fresh. Naming a reused point keeps its row style.
      for (const { row, equation, trace } of document.result.graphs) {
        if (equation.kind === 'point' && !trace && previousRows[row - 1] !== nextRows[row - 1] &&
          before.lineValues.get(row)?.kind !== 'point') attributes.initializePointAppearance(row)
      }
      host.preserveLineEnds?.(before, source)
    }
    return result
  }

  function placePoint(placement: PointPlacement) {
    if (host.isBlocked() || host.isNumberInputOpen()) return
    if (commandState) {
      if (choosingDirection()) {
        const values = directionValues(placement.point)
        if (!values) { host.commandError?.('Click on either side of the line.'); return }
        commandState.values = values
        completeCommand()
        return
      }
      if (commandState.command === 'Intersect' && commandPicks.length <= 1 && placement.constraint?.kind === 'intersection' &&
        (!commandPicks.length || [placement.constraint.first.reference, placement.constraint.second.reference].includes(commandPicks[0].reference))) {
        const { first, second, index } = placement.constraint
        constructionStart = host.snapshot()
        const row = editDocument(() => document.appendCommand('Intersect', `${first.reference}, ${second.reference}, ${index + 1}`))
        completeConstruction(row)
        return
      }
      placeCommandPoint(placement); return
    }
    const { point, constraint, existing, object } = placement
    host.focusCanvas()
    host.cancelSliderDrag()
    if (mode === 'point') {
      const before = host.snapshot()
      const row = editDocument(() => document.appendPoint(point, constraint))
      if (row === undefined) return
      host.history().replaceCurrent(before)
      completeConstruction(row)
      return
    }
    const first = document.getPoint(constructionReferences[0])
    const atFirst = first && first.x === point.x && first.y === point.y
    if (constructionReferences.length && atFirst && constructionTools[mode].closesAtFirst) {
      if (mode === 'polygon' && constructionReferences.length >= 3) finishPolygon()
      else if (mode !== 'polygon' || constructionReferences.length === 1) cancelConstruction()
      return
    }
    const last = document.getPoint(constructionReferences.at(-1)!)
    if (mode === 'polygon' && last && last.x === point.x && last.y === point.y) return
    const geometry: Geometry = object?.equation ?? { kind: 'point', point }
    if (!acceptsToolInput(mode, constructionGeometry, geometry) && !(mode === 'intersect' && constraint?.kind === 'intersection')) return
    const before = host.snapshot()
    const previousStep = captureStep()
    const source = document.source
    if (!constructionReferences.length) constructionStart = before
    // Clicking a crossing selects that branch; successive curve selections produce all branches.
    if (mode === 'intersect' && !constructionReferences.length && constraint?.kind === 'intersection') {
      const row = editDocument(() => document.appendPoint(point, constraint))
      if (row !== undefined) completeConstruction(row)
      return
    }
    const row = object?.row ?? existing?.row ?? editDocument(() => document.appendPoint(point, constraint))
    if (row === undefined) return
    const reference = editDocument(() => document.objectReference(row, geometry, object?.name))
    if (!reference) return
    if (geometry.kind === 'point' && !object && !existing) createdPointRows.push(row)
    if (geometry.kind !== 'point' && constructionReferences.includes(reference)) return
    constructionReferences.push(reference)
    constructionGeometry.push(geometry)
    completed = undefined
    backSteps.push(previousStep)
    const count = toolInputCount(mode, constructionGeometry[0])
    if (constructionReferences.length === count && !constructionTools[mode].numberInput) {
      const command = constructionTools[mode].command
      if (!command) return
      const inputs = toolArguments(mode, constructionReferences, constructionGeometry)
      const output = editDocument(() => document.appendConstruction(command, inputs))
      completeConstruction(output)
      return
    }
    inputRows.push(row)
    select([...new Set(inputRows)])
    if (source !== document.source) host.history().replaceCurrent(before)
    host.present()
    if (source !== document.source) {
      host.history().record(host.snapshot())
      constructionSteps++
    }
    const input = constructionTools[mode].numberInput
    if (input) host.openNumberInput(input.label, input.positive)
    notifyTool()
  }

  function finishPolygon() {
    const row = editDocument(() => document.appendPolygon(constructionReferences))
    if (row === undefined) return
    completeConstruction(row)
  }

  function updateCommand() {
    if (!commandState) return
    const fields = commandState.plans[commandState.plan].fields
    const next = fields.findIndex((field, index) => field.kind === 'object' &&
      (field.multiple || !commandState!.values[index].length))
    commandState.active = next >= 0 ? next : fields.findIndex((field, i) => field.kind !== 'object' && !confirmed.has(i))
    if (commandState.restriction?.choosing && commandPicks.length) commandState.active = -1
    commandState.canBack = !!backSteps.length
    host.commandInput?.(commandState)
    if (choosingDirection()) host.focusCanvas()
  }

  function completeCommand() {
    if (!commandState) return
    try {
      if (commandState.restriction?.choosing) throw new Error(commandPicks.length ? 'Choose a restriction type.' : 'Select a movable point first.')
      const { command, plans, plan, values } = commandState
      const spec = plans[plan]
      const inputs = spec.fields.map((field, index) => {
        const value = values[index]
        if (field.multiple ? value.length < (field.minimum ?? 0) : !value[0]?.trim()) throw new Error(`Choose ${field.label.toLowerCase()}.`)
        if (field.kind !== 'number' && field.kind !== 'side') return value
        const number = Number(value[0])
        if (!validCommandNumber(field, value[0])) {
          throw new Error(`Enter a finite ${field.type === 'Integer' ? 'integer' : 'number'} for ${field.label.toLowerCase()}.`)
        }
        return [String(number)]
      })
      constructionStart ??= host.snapshot()
      const args = commandState.restriction ? restrictionArguments(commandState, inputs) : spec.arguments(inputs)
      const row = editDocument(() => document.appendCommand(command, args.join(', ')))
      completeConstruction(row)
    } catch (error) {
      if (commandState && commandState.active < 0) {
        const index = commandState.plans[commandState.plan].fields.findLastIndex(field => field.kind !== 'object')
        if (index >= 0) {
          confirmed.delete(index)
          commandState.active = index
          host.commandInput?.(commandState)
        }
      }
      host.commandError?.(error instanceof Error ? error.message : 'Could not create construction.')
    }
  }

  function placeCommandPoint(placement: PointPlacement) {
    const state = commandState!
    if (state.restriction) {
      if (state.restriction.choosing && commandPicks.length) return
      const row = placement.object?.row ?? placement.existing?.row
      if (row === undefined) { host.commandError?.('Select an existing object.'); return }
      if (!commandPicks.length && !document.result.editablePoints.has(row)) {
        host.commandError?.('Select a movable point.'); return
      }
    }
    const geometry: Geometry = placement.object?.equation ?? { kind: 'point', point: placement.point }
    const candidates = (state.candidates ?? [state.plan]).filter(index => commandPickValues(state.plans[index], [...commandPicks, { reference: '', geometry }]))
    if (!candidates.length) return
    host.focusCanvas(); host.cancelSliderDrag()
    const previousStep = captureStep()
    const before = host.snapshot(), source = document.source
    constructionStart ??= before
    const row = placement.object?.row ?? placement.existing?.row ?? editDocument(() => document.appendPoint(placement.point, placement.constraint))
    if (row === undefined) return
    const reference = editDocument(() => document.objectReference(row, geometry, placement.object?.name))
    if (!reference) return
    if (geometry.kind === 'point' && !placement.object && !placement.existing) createdPointRows.push(row)
    commandPicks.push({ reference, geometry })
    state.candidates = candidates
    const previous = state.plan
    state.plan = candidates[0]
    const values = commandPickValues(state.plans[state.plan], commandPicks)!
    if (previous === state.plan) state.plans[state.plan].fields.forEach((field, i) => { if (field.kind !== 'object') values[i] = state.values[i] })
    state.values = values
    constructionReferences.push(reference)
    completed = undefined
    backSteps.push(previousStep)
    inputRows.push(row)
    select([...new Set(inputRows)])
    if (source !== document.source) host.history().replaceCurrent(before)
    host.present()
    if (source !== document.source) { host.history().record(host.snapshot()); constructionSteps++ }
    updateCommand()
    if (state.restriction && commandPicks.length === 1) {
      restrictionTarget = captureStep()
      restrictionTarget.command!.restriction!.choosing = true
      restrictionTarget.command!.active = -1
    }
    const fields = state.plans[state.plan].fields
    if (!state.restriction && fields.every((field, i) => field.kind === 'object' && !field.multiple && state.values[i].length)) completeCommand()
  }

  function previewReference(placement: PointPlacement): string | undefined {
    return placement.object ? document.previewReference(placement.object.row, placement.object.equation, placement.object.name) :
      `(${placement.point.x},${placement.point.y})`
  }

  function previewCommand(placement?: PointPlacement): Geometry[] {
    const state = commandState!
    if (state.restriction) return []
    const candidates = placement ? state.candidates ?? [state.plan] : [state.plan]
    // Check all remaining overloads before considering the hovered point. A
    // cursor must not silently choose a point over an available curve/region.
    if (placement && !candidates.every(index => {
      const spec = state.plans[index], values = commandPickValues(spec, commandPicks)!
      const next = spec.fields.find((field, i) => field.kind === 'object' && (field.multiple || !values[i].length))
      return next?.type === 'Point'
    })) return []
    const geometry: Geometry | undefined = placement && (placement.object?.equation ?? { kind: 'point', point: placement.point })
    if (geometry && geometry.kind !== 'point') return []
    const reference = placement && previewReference(placement)
    if (placement && !reference) return []
    for (const index of candidates) {
      const spec = state.plans[index]
      const values = placement ? commandPickValues(spec, [...commandPicks, { reference: reference!, geometry: geometry! }]) : state.values
      if (!values) continue
      if (placement) spec.fields.forEach((field, i) => {
        if (field.kind !== 'object') values[i] = index === state.plan ? state.values[i] : []
      })
      const ready = spec.fields.every((field, i) => {
        if (field.multiple) return values[i].length >= (field.minimum ?? 0)
        const value = values[i][0]
        return !!value?.trim() && (field.kind !== 'number' || validCommandNumber(field, value))
      })
      if (ready) return document.previewCommand(state.command, spec.arguments(values))
    }
    return []
  }

  function initializeCommand(command: string, plan?: number) {
    const plans = commandPlans(command)
    const candidates = plan === undefined ? automaticCommandPlans(command, plans) : [plan]
    const selected = candidates[0]
    if (!plans[selected]) return
    commandChoice = { command, plan }
    commandState = { command, plans, plan: selected, values: plans[selected].fields.map(() => []), active: -1, candidates }
    if (command === 'Restrict') commandState.restriction = { choosing: plan === undefined, comparison: '==', negated: false }
    updateCommand()
  }

  return {
    constructSelected(objects: readonly DisplayedGraph[], tool: ToolMode | { command: string }, repeat = true): boolean {
      if (tool === 'point' || typeof tool !== 'string' && tool.command === 'Point') return false
      const geometry = objects.map(object => object.equation)
      const match = typeof tool === 'string' ? undefined : selectedCommandInputs(tool.command, geometry)
      const order = typeof tool === 'string' ? selectedToolInputs(tool, geometry) : match?.order
      if (!order) return false
      // Resolve references only after a complete match, so failed attempts never name rows.
      if (objects.some(object => !document.previewReference(object.row, object.equation, object.name))) return false
      const before = host.snapshot()
      constructionStart = before
      const references = objects.map(object => editDocument(() => object.name ?? document.objectReference(object.row, object.equation))!)
      const ordered = order.map(index => references[index])
      let row: number
      try {
        row = editDocument(() => {
          if (typeof tool !== 'string') {
            const values = commandPickValues(match!.plan, order.map(index => ({ reference: references[index], geometry: geometry[index] })))!
            return document.appendCommand(tool.command, match!.plan.arguments(values).join(', '))
          }
          return tool === 'polygon' ? document.appendPolygon(ordered)! :
            document.appendConstruction(constructionTools[tool].command!, toolArguments(tool, ordered, order.map(index => geometry[index])))
        })
      } catch {
        document.restore(before.document)
        attributes.restore(before.attributes)
        constructionStart = undefined
        host.present()
        return false
      }
      mode = typeof tool === 'string' ? tool : 'pointer'
      commandChoice = typeof tool === 'string' ? undefined : tool
      persistent = repeat
      completeConstruction(row, true)
      return true
    },
    historySnapshot, suspendHistory, resumeHistory,
    get provisionalSteps() { return constructionSteps },
    get mode() { return mode },
    get pending() { return constructionReferences.length > 0 || !!commandState },
    get active() { return mode !== 'pointer' || !!commandState },
    get atFirstStep() { return !backSteps.length },
    get canBack() { return !!backSteps.length },
    get canUndoCompleted() {
      if (!completed || backSteps.length) return false
      const current = host.history().snapshot()
      return current.entries[current.index] === completed.snapshot
    },
    restartCompleted() {
      if (!completed) return
      const { mode: tool, command } = completed
      mode = tool
      resetConstruction()
      if (command) initializeCommand(command.command, command.plan)
    },
    back,
    restart,
    get highlights(): ReadonlyMap<number, readonly string[]> {
      const colors = new Map<number, string[]>()
      inputRows.forEach((row, index) => {
        const picks = colors.get(row) ?? []
        picks.push(constructionInputColor(index, !!commandState?.restriction))
        colors.set(row, picks)
      })
      return colors
    },
    get firstPoint() { return document.getPoint(constructionReferences[0]) },
    get reusePoints() { return !choosingDirection() && (!!commandState || !!constructionTools[mode].reusePoints) },
    get rawPointer() { return choosingDirection() },
    setMode(next: ToolMode, repeat = true) { completed = undefined; mode = next; persistent = repeat; notifyTool() },
    accepts(geometry: Geometry) {
      if (choosingDirection()) return false
      if (commandState?.restriction?.choosing && commandPicks.length) return false
      return commandState ? (commandState.candidates ?? [commandState.plan]).some(index =>
        !!commandPickValues(commandState!.plans[index], [...commandPicks, { reference: '', geometry }])) : acceptsToolInput(mode, constructionGeometry, geometry)
    },
    startCommand(command: string, plan?: number, repeat = true) {
      cancelConstruction()
      mode = 'pointer'
      persistent = repeat
      initializeCommand(command, plan)
    },
    changeCommandPlan(plan: number) {
      const command = commandState?.command
      if (!command) return
      if (commandState?.restriction) {
        if (!restrictionTarget || !commandState.plans[plan]) return
        const target = restrictionTarget
        restoreStep(target)
        backSteps = backSteps.slice(0, 1)
        backSteps.push(target)
        const state = commandState!
        const label = state.plans[plan].label.split(':')[0]
        state.candidates = state.plans.flatMap((entry, index) => entry.label.split(':')[0] === label ? [index] : [])
        state.plan = plan
        state.values = commandPickValues(state.plans[plan], commandPicks)!
        state.restriction = { choosing: false, comparison: '==', negated: false }
        host.present()
        updateCommand()
        return
      }
      cancelConstruction()
      initializeCommand(command, plan)
    },
    setRestrictionOptions(comparison: string, negated: boolean) {
      if (!commandState?.restriction || !restrictionComparisons.some(([operator]) => operator === comparison)) return
      commandState.restriction.comparison = comparison
      commandState.restriction.negated = negated
    },
    pickCommandField(index: number) {
      if (!commandState) return
      commandState.active = index
      host.commandInput?.(commandState)
      host.focusCanvas()
    },
    setCommandValue(index: number, value: string) {
      completed = undefined
      if (commandState) commandState.values[index] = value ? [value] : []
    },
    clearCommandField(index: number) {
      if (!commandState) return
      commandState.values[index] = []
      updateCommand()
    },
    advanceCommand() {
      if (!commandState) return
      if (commandState.restriction) { completeCommand(); return }
      const { active, plans, plan, values } = commandState
      const field = plans[plan].fields[active]
      if (field?.kind === 'side') { host.focusCanvas(); return }
      if (field && field.kind !== 'object') {
        const text = values[active][0]?.trim()
        if (!text || field.kind === 'number' && !validCommandNumber(field, text)) {
          const range = field.range ? ` from ${field.range.min} to ${field.range.max}` : ''
          host.commandError?.(`Enter ${field.type === 'Integer' ? 'an integer' : 'a value'}${range} for ${field.label.toLowerCase()}.`)
          return
        }
        if (plans[plan].fields.some((field, index) => field.kind !== 'object' && index !== active && !confirmed.has(index))) {
          backSteps.push(captureStep())
        }
        confirmed.add(active)
        updateCommand()
        if (commandState.active >= 0) return
      }
      completeCommand()
    },
    completeCommand,
    preview(placement: PointPlacement) {
      if (choosingDirection()) return placement ? previewDirection(placement.point) : []
      if (commandState) return previewCommand(placement)
      if (host.isNumberInputOpen() || !pointOnlyToolInput(mode, constructionGeometry)) return []
      const geometry: Geometry = placement.object?.equation ?? { kind: 'point', point: placement.point }
      if (geometry.kind !== 'point') return []
      if (mode === 'point') return [geometry]
      if (mode === 'polygon') return document.previewPolygon(constructionReferences, placement.point)
      const inputs = [...constructionGeometry, geometry]
      if (inputs.length !== toolInputCount(mode, inputs[0])) return []
      const reference = previewReference(placement)
      const command = constructionTools[mode].command
      return command && reference ? document.previewCommand(command,
        toolArguments(mode, [...constructionReferences, reference], inputs)) : []
    },
    overlay() {
      if (choosingDirection()) return []
      if (commandState) {
        const field = commandState.plans[commandState.plan].fields[commandState.active]
        return field?.kind === 'object' ? [] : previewCommand()
      }
      return mode === 'circleRadius' && host.isNumberInputOpen() && numericValue !== undefined ?
        document.previewConstruction('Circle', constructionReferences, { x: 0, y: 0 }, numericValue) : []
    },
    setNumber(value: number | undefined) { numericValue = value },
    completeNumber(value: number) {
      const row = editDocument(() => mode === 'segmentLength' ? document.appendLengthSegment(constructionReferences[0], value) :
        document.appendConstruction('Circle', [constructionReferences[0], String(value)]))
      completeConstruction(row)
    },
    prepareSourceEdit(source: string, edit?: SourceEdit) {
      return createdPointRows.length ?
        { source: removeEditedRows(document.source, source, createdPointRows, edit), edit: undefined } : { source, edit }
    },
    place: placePoint,
    reset: resetConstruction,
    cancel: cancelConstruction,
  }
}
