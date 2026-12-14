/* Retains appearance by surviving line and by the name and type of finished objects. */
import { reconcileLineInputs, type SourceEdit } from '../document/input-history'
import { attributeKeys, defaultAttributes, defaultTraceAttributes, presetAttributeKeys, restyleAttributes, type ObjectAttributes } from './attributes'

export interface AttributeTarget {
  row: number
  name?: string
  kind: 'point' | 'curve' | 'slider' | 'region' | 'polygon' | 'angle' | 'measurement'
  curveType?: 'Line' | 'Ray' | 'Segment' | 'Arc' | 'Circle' | 'Ellipse' | 'Parabola' | 'Hyperbola' | 'Conic'
  preview?: boolean
  line?: boolean
  conic?: boolean
  segment?: boolean
  trace?: boolean
  traceSource?: number
}
// Only overrides are user choices; the other cached values follow current defaults.
// automaticColor is read only to migrate workspaces from the earlier color-only fix.
export type SavedAttributes = Omit<ObjectAttributes, 'size' | 'thickness' | 'opacity' | 'labelVisible'> &
  Partial<Pick<ObjectAttributes, 'size' | 'thickness' | 'opacity' | 'labelVisible'>> & {
    overrides?: readonly (keyof ObjectAttributes)[]
    automaticColor?: boolean
  }
export interface AttributeSnapshot {
  // Keys are type:name, with a trace: prefix for traces. Older snapshots used bare names.
  named: ReadonlyMap<string, SavedAttributes>
  byLine: ReadonlyMap<number, SavedAttributes>
}

const traceLabelKeys: readonly (keyof ObjectAttributes)[] = ['label', 'labelVisible', 'labelPlacements', 'labelPosition', 'lineLabelPosition']
const unlabeled = { labelVisible: false, label: undefined, labelPlacements: undefined, labelPosition: undefined, lineLabelPosition: undefined }

const strokeTarget = (target: AttributeTarget) => ['curve', 'polygon', 'angle'].includes(target.kind)
const fillTarget = (target: AttributeTarget) => !!target.conic || ['region', 'polygon', 'angle'].includes(target.kind)
const markerTarget = (target: AttributeTarget) => target.kind === 'curve' && target.segment || target.kind === 'angle'

function appearanceKey(target: AttributeTarget): string | undefined {
  if (target.name && !target.preview) return `${target.trace ? 'trace:' : ''}${target.curveType ?? target.kind}:${target.name}`
}

function markerAttributes(target: AttributeTarget, value: Pick<ObjectAttributes, 'markerStyle' | 'markerCount' | 'markerSize'>) {
  if (!markerTarget(target)) return {}
  return {
    ...(value.markerStyle !== undefined ? { markerStyle: value.markerStyle } : {}),
    ...(value.markerCount !== undefined ? { markerCount: value.markerCount } : {}),
    ...(value.markerSize !== undefined ? { markerSize: value.markerSize } : {}),
  }
}

function legacyOverrides(saved: SavedAttributes): (keyof ObjectAttributes)[] {
  return attributeKeys.filter(key => saved[key] !== undefined && !(key === 'color' && saved.automaticColor))
}

function sameAttribute(key: keyof ObjectAttributes, before: Partial<ObjectAttributes>, after: Partial<ObjectAttributes>): boolean {
  return key === 'lineExtent' || key === 'labelPlacements' ?
    JSON.stringify(before[key]) === JSON.stringify(after[key]) : before[key] === after[key]
}

export function createAttributeStore(defaults: (target: AttributeTarget) => ObjectAttributes = target => ({
  ...defaultAttributes, labelVisible: ['point', 'slider', 'angle', 'measurement'].includes(target.kind),
}), { rememberNames = true } = {}) {
  let named = new Map<string, SavedAttributes>()
  let legacyNames: string[] = []
  let byLine = new Map<number, SavedAttributes>()
  let targets = new Map<number, AttributeTarget>()
  let rows = new Map<number, ObjectAttributes>()

  function remember(target: AttributeTarget, saved: SavedAttributes, retainLine = true) {
    const base = baseAttributes(target)
    const overrides = (saved.overrides ?? legacyOverrides(saved)).filter(key => !target.trace || !traceLabelKeys.includes(key))
    const chosen = Object.fromEntries(overrides.map(key => [key, saved[key]]))
    const value = { ...base, ...chosen } as ObjectAttributes
    const { lineExtent, angleDisplay, decimalPlaces, lineStyle, fillStyle, fillColor, pointStyle, markerStyle, markerCount, markerSize, ...common } = value
    const displayed = {
      ...base, ...common, ...(target.kind === 'point' && pointStyle ? { pointStyle } : {}), ...(target.line && lineExtent ? { lineExtent } : {}),
      ...(target.kind === 'angle' && angleDisplay ? { angleDisplay } : {}),
      ...(['angle', 'measurement'].includes(target.kind) && decimalPlaces !== undefined ? { decimalPlaces } : {}),
      ...markerAttributes(target, { markerStyle, markerCount, markerSize }),
      ...(strokeTarget(target) && lineStyle ? { lineStyle } : {}),
      ...(fillTarget(target) && fillStyle ? { fillStyle } : {}),
      ...(fillTarget(target) && fillColor ? { fillColor } : {}),
      size: target.kind === 'point' || target.kind === 'slider' ? value.size : base.size,
      thickness: target.kind === 'curve' || target.kind === 'slider' || target.kind === 'polygon' || target.kind === 'angle' ? value.thickness : base.thickness,
      opacity: fillTarget(target) ? value.opacity : base.opacity,
    }
    if (target.trace) Object.assign(displayed, unlabeled)
    const { automaticColor: _automaticColor, ...cached } = saved
    const next = { ...cached, ...applicable(target, displayed), overrides }
    const key = appearanceKey(target)
    if (key && rememberNames) named.set(key, next)
    if (retainLine) byLine.set(target.row, next)
    rows.set(target.row, displayed)
  }

  function baseAttributes(target: AttributeTarget): ObjectAttributes {
    const base = target.trace ? defaultTraceAttributes : defaults(target)
    return { ...base, size: target.kind === 'slider' ? 14 : base.size,
      color: target.traceSource !== undefined ? rows.get(target.traceSource)?.color ?? base.color : base.color,
      fillColor: target.kind === 'angle' ? 'boundary' : base.fillColor ?? 'none' }
  }

  function refreshTraceColors() {
    for (const target of targets.values()) {
      const saved = byLine.get(target.row)
      if (target.traceSource !== undefined) remember(target, saved ?? { ...baseAttributes(target), overrides: [] }, !!saved)
    }
  }

  function applicable(target: AttributeTarget, value: ObjectAttributes): SavedAttributes {
    const { size, thickness, opacity, lineExtent, angleDisplay, decimalPlaces, lineStyle, fillStyle, fillColor, pointStyle, markerStyle, markerCount, markerSize, ...common } = value
    if (target.trace) Object.assign(common, unlabeled)
    if (common.label === '' && target.kind !== 'angle' && target.kind !== 'measurement') common.label = undefined
    return {
      ...common,
      ...(target.kind === 'point' && pointStyle ? { pointStyle } : {}),
      ...(target.line && lineExtent ? { lineExtent } : {}),
      ...(target.kind === 'angle' && angleDisplay ? { angleDisplay } : {}),
      ...(['angle', 'measurement'].includes(target.kind) && decimalPlaces !== undefined ? { decimalPlaces } : {}),
      ...markerAttributes(target, { markerStyle, markerCount, markerSize }),
      ...(strokeTarget(target) && lineStyle ? { lineStyle } : {}),
      ...(fillTarget(target) && fillStyle ? { fillStyle } : {}),
      ...(fillTarget(target) && fillColor ? { fillColor } : {}),
      ...(target.kind === 'point' || target.kind === 'slider' ? { size } : {}),
      ...(target.kind === 'curve' || target.kind === 'slider' || target.kind === 'polygon' || target.kind === 'angle' ? { thickness } : {}),
      ...(fillTarget(target) ? { opacity } : {}),
    }
  }

  function updateEndpointReferences(reference: (value: string | undefined) => string | undefined) {
    function update<K>(entries: Map<K, SavedAttributes>) {
      for (const [key, value] of entries) {
        if (!value.lineExtent) continue
        entries.set(key, { ...value, lineExtent: { ...value.lineExtent,
          from: reference(value.lineExtent.from), to: reference(value.lineExtent.to) } })
      }
    }
    update(named)
    update(byLine)
  }

  function moveEndpointRows(mapping: ReadonlyMap<number, number>) {
    updateEndpointReferences(value => value?.startsWith('row:') ?
      `row:${mapping.get(Number(value.slice(4))) ?? 0}` : value)
  }

  return {
    get rows(): ReadonlyMap<number, ObjectAttributes> { return rows },
    applyStyle(style: (target: AttributeTarget) => ObjectAttributes): boolean {
      let changed = false
      for (const target of targets.values()) {
        if (target.trace) continue
        const saved = byLine.get(target.row)
        if (!saved) continue
        const supplied = style(target), base = baseAttributes(target)
        const styled = restyleAttributes(rows.get(target.row)!, supplied)
        const overrides = new Set(saved.overrides)
        for (const key of presetAttributeKeys) {
          if (sameAttribute(key, supplied, base)) overrides.delete(key)
          else overrides.add(key)
        }
        const next = { ...saved, ...applicable(target, styled), overrides: attributeKeys.filter(key => overrides.has(key)) }
        changed = JSON.stringify(saved) !== JSON.stringify(next) || changed
        remember(target, next)
      }
      refreshTraceColors()
      return changed
    },
    rebaseDefaults() {
      for (const target of targets.values()) {
        const saved = byLine.get(target.row)
        remember(target, saved ?? { ...baseAttributes(target), overrides: [] }, !!saved)
      }
    },
    renameReferences(previous: string, next: string) {
      updateEndpointReferences(value => value === `name:${previous}` ? `name:${next}` : value)
    },
    initializePointAppearance(row: number) {
      byLine.set(row, { ...baseAttributes({ row, kind: 'point' }), overrides: [] })
    },
    resolve(objects: readonly AttributeTarget[]) {
      targets = new Map(objects.map(object => [object.row, object]))
      rows = new Map()
      for (const object of objects) {
        const key = appearanceKey(object)
        // Surviving rows keep their appearance even when the new name has a saved style.
        const saved = byLine.get(object.row) ?? (key && object.name ? named.get(key) ?? named.get(object.name) : undefined)
        const base = baseAttributes(object)
        const legacy = saved && saved.overrides === undefined
        const value = {
          ...base,
          ...saved,
          // Older workspaces used opacity alone to switch shading on and off.
          ...(legacy && fillTarget(object) && saved.fillStyle === undefined ? {
            fillStyle: 'solid' as const,
            fillColor: saved.fillColor ?? (saved.opacity && saved.opacity > 0 ? 'boundary' : base.fillColor),
            opacity: saved.opacity === 0 ? base.opacity : saved.opacity ?? base.opacity,
          } : {}),
          ...(legacy && fillTarget(object) && saved.fillStyle === 'none' ? { fillStyle: 'solid' as const, fillColor: 'none' } : {}),
          ...(legacy && fillTarget(object) && saved.fillStyle && saved.fillStyle !== 'none' && saved.fillColor === undefined ? { fillColor: 'boundary' } : {}),
        }
        const overrides = new Set(saved?.overrides ?? (saved ? legacyOverrides(saved) : []))
        if (legacy && fillTarget(object) && [saved.opacity, saved.fillStyle, saved.fillColor].some(item => item !== undefined)) {
          for (const key of ['opacity', 'fillColor', 'fillStyle'] as const) {
            if (value[key] !== saved[key]) overrides.add(key)
          }
        }
        // A fresh bracket preview must leave the row free to recall its style on completion.
        remember(object, { ...saved, ...applicable(object, value), overrides: attributeKeys.filter(key => overrides.has(key)) },
          !object.preview || !!saved)
      }
      // Untyped entries can only be migrated against the objects present in the restored snapshot.
      for (const name of legacyNames) named.delete(name)
      legacyNames.length = 0
    },
    update(row: number, value: ObjectAttributes, explicitKeys: readonly (keyof ObjectAttributes)[] = []): boolean {
      const target = targets.get(row)
      const current = rows.get(row)
      if (!target || !current) return false
      const next = applicable(target, value)
      const previous = applicable(target, current)
      const keys = Object.keys({ ...previous, ...next }) as (keyof ObjectAttributes)[]
      const saved = byLine.get(row)
      const overrides = new Set(saved?.overrides)
      let changed = false
      for (const key of keys) {
        if (!sameAttribute(key, previous, next)) {
          changed = true
          overrides.add(key)
          Object.assign(next, { [key]: value[key] })
        }
        if (explicitKeys.includes(key) && !(target.trace && traceLabelKeys.includes(key)) && !overrides.has(key)) { overrides.add(key); changed = true }
      }
      if (!changed) return false
      // Preserve settings for currently inapplicable dimensions through family changes.
      remember(target, {
        ...saved, ...next, overrides: attributeKeys.filter(key => overrides.has(key)),
      })
      refreshTraceColors()
      return true
    },
    // Construction commands retain row order while filling assignments, solving
    // literal coordinates, and appending outputs. Reconcile those edits separately.
    reconcileConstruction(previous: string, next: string) {
      const rows = previous.split('\n'), after = next.split('\n')
      for (let index = 0; index < rows.length; index++) {
        if (rows[index] === after[index]) continue
        const before = rows.join('\n')
        rows[index] = after[index]
        this.reconcile(before, rows.join('\n'))
      }
      this.reconcile(rows.join('\n'), next)
    },
    reconcile(previous: string, next: string, edit?: SourceEdit) {
      const oldRows = previous.split('\n')
      const nextRows = next.split('\n')
      const surviving = reconcileLineInputs(oldRows, nextRows,
        new Map(oldRows.map((_, index) => [index + 1, index + 1])), edit)
      moveEndpointRows(new Map([...surviving].map(([row, oldRow]) => [oldRow, row])))
      byLine = reconcileLineInputs(oldRows, nextRows, byLine, edit)
    },
    deleteRows(removed: ReadonlySet<number>) {
      const deleted = [...removed].sort((a, b) => a - b)
      const endpointRows = new Set([...named.values(), ...byLine.values()].flatMap(value =>
        [value.lineExtent?.from, value.lineExtent?.to].flatMap(reference => reference?.startsWith('row:') ? [Number(reference.slice(4))] : [])))
      moveEndpointRows(new Map([...endpointRows].filter(row => !removed.has(row))
        .map(row => [row, row - deleted.filter(before => before < row).length])))
      byLine = new Map([...byLine].filter(([row]) => !removed.has(row))
        .map(([row, value]) => [row - deleted.filter(before => before < row).length, value]))
    },
    snapshot(): AttributeSnapshot { return { named: new Map(named), byLine: new Map(byLine) } },
    restore(state: AttributeSnapshot) {
      named = new Map(state.named)
      legacyNames = [...named.keys()].filter(name => !name.includes(':'))
      byLine = new Map(state.byLine)
      targets = new Map()
      rows = new Map()
    },
  }
}
