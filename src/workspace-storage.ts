/* Saves the current workspace locally; validates versioned data before restoring it. */
import { validateAppearance, type AppearanceSettings } from './presentation/appearance-defaults'
import type { DocumentSnapshot, SliderInput } from './document/model'
import type { Point, PointInput, CurveParameter } from './geometry/types'
import type { IntersectionTrack } from './geometry/intersection-tracking'
import type { AttributeSnapshot, SavedAttributes } from './presentation/attribute-store'
import type { ViewState } from './canvas/view'
import { trimHistory, type HistoryState } from './document/history'
import { validColor } from './presentation/recent-colors'
import { validCanvasComment } from './document/comments'
import { validCanvasImage } from './document/images'
import { validateAsymptoteSettings } from './presentation/asymptote-validation'
import type { AsymptoteSettings } from './presentation/asymptote'
import { attributeKeys } from './presentation/attributes'
import { renamingFilterOptions, type RenamingFilter } from './presentation/renaming-filters'

const storageKey = 'geometryapp.workspace'
export const savedHistoryLimit = 21
export interface WorkspaceSnapshot {
  document: DocumentSnapshot
  attributes: AttributeSnapshot
  view: ViewState
  axesVisible: boolean
  appearance?: AppearanceSettings // Older projects use Classic defaults.
  appearancePreset?: string
}
export interface WorkspaceState extends WorkspaceSnapshot {
  asymptote?: { settings: AsymptoteSettings; attributes: AttributeSnapshot }
  renamingFilters?: readonly RenamingFilter[]
  recentColors?: readonly string[]
  sliderPositions: ReadonlyMap<number, Point>
  history?: HistoryState<WorkspaceSnapshot>
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const positiveInteger = (value: unknown): value is number => finite(value) && Number.isSafeInteger(value) && value > 0
const text = (value: unknown): value is string => typeof value === 'string'
const point = (value: unknown): value is Point => record(value) && finite(value.x) && finite(value.y)
const complex = (value: unknown): boolean => record(value) && finite(value.re) && finite(value.im)
function homogeneousPoint(value: unknown): boolean {
  return Array.isArray(value) && value.length === 3 && value.every(complex) && value.some(z => z.re !== 0 || z.im !== 0)
}

function parameter(value: unknown): value is CurveParameter {
  return record(value) && finite(value.value) &&
    (value.kind === 'line' || value.kind === 'conic' ||
      (value.kind === 'parallel' || value.kind === 'crossing') && (value.branch === -1 || value.branch === 1))
}
function pointInput(value: unknown): value is PointInput {
  return point(value) && (!('parameters' in value) || Array.isArray(value.parameters) && value.parameters.every(parameter)) &&
    (!('cp' in value) || homogeneousPoint(value.cp)) &&
    (!('cpInitial' in value) || homogeneousPoint(value.cpInitial)) &&
    (!('locked' in value) || value.locked === true) &&
    (!('retainPrecision' in value) || value.retainPrecision === true)
}
function sliderInput(value: unknown): value is SliderInput {
  return record(value) && positiveInteger(value.id) && finite(value.value)
}
function attributeOverrides(value: unknown, saved: Record<string, unknown>): boolean {
  return Array.isArray(value) && value.every(key => attributeKeys.includes(key)) &&
    new Set(value).size === value.length &&
    ['size', 'thickness', 'opacity', 'labelVisible'].every(key => !value.includes(key) || saved[key] !== undefined)
}
function attributes(value: unknown): value is SavedAttributes {
  return record(value) && typeof value.hidden === 'boolean' && text(value.color) && /^#[0-9a-f]{6}$/i.test(value.color) &&
    (value.automaticColor === undefined || typeof value.automaticColor === 'boolean') &&
    (value.overrides === undefined || attributeOverrides(value.overrides, value)) &&
    (value.inversionFullCircles === undefined || typeof value.inversionFullCircles === 'boolean') &&
    (value.label === undefined || text(value.label)) &&
    (value.labelPlacements === undefined || record(value.labelPlacements) &&
      Object.values(value.labelPlacements).every(placement => record(placement) && point(placement.offset) &&
        (placement.parameter === undefined || parameter(placement.parameter)))) &&
    (value.labelVisible === undefined || typeof value.labelVisible === 'boolean') &&
    (value.labelPosition === undefined || value.labelPosition === 'automatic' || value.labelPosition === 'fixed') &&
    (value.lineLabelPosition === undefined || value.lineLabelPosition === 'screen' || value.lineLabelPosition === 'parameter') &&
    (value.decimalPlaces === undefined || finite(value.decimalPlaces) && Number.isInteger(value.decimalPlaces) && value.decimalPlaces >= 0 && value.decimalPlaces <= 15) &&
    (value.angleDisplay === undefined || value.angleDisplay === 'smaller' || value.angleDisplay === 'directional') &&
    (value.pointStyle === undefined || ['dot', 'ring', 'adaptive'].includes(value.pointStyle as string)) &&
    (value.lineStyle === undefined || ['solid', 'dotted', 'dashed'].includes(value.lineStyle as string)) &&
    (value.markerStyle === undefined || ['none', 'ticks', 'slashes', 'crosses', 'arcs'].includes(value.markerStyle as string)) &&
    (value.markerCount === undefined || positiveInteger(value.markerCount) && value.markerCount <= 4) &&
    (value.markerSize === undefined || finite(value.markerSize) && value.markerSize >= 4 && value.markerSize <= 24) &&
    (value.fillColor === undefined || value.fillColor === 'none' || value.fillColor === 'boundary' || validColor(value.fillColor)) &&
    (value.fillStyle === undefined || ['none', 'solid', 'striped', 'dotted', 'crosshatched'].includes(value.fillStyle as string)) &&
    (value.lineExtent === undefined || record(value.lineExtent) &&
      (value.lineExtent.mode === 'screen' || value.lineExtent.mode === 'outermost') &&
      (value.lineExtent.arrows === undefined || typeof value.lineExtent.arrows === 'boolean') &&
      [value.lineExtent.startExtension, value.lineExtent.endExtension].every(distance => distance === undefined || finite(distance) && distance >= 0 && distance <= 1e12)) &&
    ['size', 'thickness'].every(key => value[key] === undefined || finite(value[key]) && value[key] > 0) &&
    (value.opacity === undefined || finite(value.opacity) && value.opacity >= 0 && value.opacity <= 1)
}
function trackedPoint(value: unknown): value is Point & { radius?: number } {
  return record(value) && (value.radius === undefined || finite(value.radius) && value.radius > 0) && point(value) && (!('cp' in value) || homogeneousPoint(value.cp)) &&
    (value.complexRadius===undefined||complex(value.complexRadius))
}
function track(value: unknown): value is IntersectionTrack {
  return record(value) && record(value.frame) && point(value.frame.origin) && point(value.frame.axis) &&
    finite(value.frame.scale) && value.frame.scale > 0 && Array.isArray(value.branches) &&
    value.branches.every(branch => record(branch) && trackedPoint(branch.point) && trackedPoint(branch.local) && typeof branch.visible === 'boolean')
}

function readMap<K, V>(value: unknown, key: (value: unknown) => value is K, item: (value: unknown) => value is V): Map<K, V> {
  if (!Array.isArray(value) || !value.every(entry => Array.isArray(entry) && entry.length === 2 && key(entry[0]) && item(entry[1]))) {
    throw new Error('Invalid workspace entries')
  }
  return new Map(value)
}

// Update retired attribute formats in both live and historical snapshots.
function migrateAttributeEntries(value: unknown): unknown {
  if (!Array.isArray(value)) return value
  return value.map(entry => {
    if (!Array.isArray(entry) || entry.length !== 2 || !record(entry[1])) return entry
    const { significantFigures, ...saved } = entry[1]
    if (significantFigures !== undefined && (!positiveInteger(significantFigures) || significantFigures > 15)) {
      throw new Error('Invalid caption precision')
    }
    if (saved.decimalPlaces === undefined && significantFigures !== undefined) saved.decimalPlaces = significantFigures
    if (record(saved.lineExtent)) {
      const { from: _from, to: _to, ...extent } = saved.lineExtent
      if (extent.mode === 'points') extent.mode = 'outermost'
      saved.lineExtent = extent
    }
    if (Array.isArray(saved.overrides)) {
      saved.overrides = saved.overrides.map(key => key === 'significantFigures' ? 'decimalPlaces' : key)
    }
    return [entry[0], saved]
  })
}

function readAttributeSnapshot(state: Record<string, unknown>): AttributeSnapshot {
  return {
    named: readMap(migrateAttributeEntries(state.named), text, attributes),
    byLine: readMap(migrateAttributeEntries(state.byLine), positiveInteger, attributes),
  }
}

function readSnapshot(state: unknown, legacy = false, fallbackAppearance?: AppearanceSettings, fallbackPreset?: string): WorkspaceSnapshot {
  if (!record(state) || !record(state.document) || !text(state.document.source) ||
    !record(state.attributes) || !record(state.view) || !point(state.view.center) ||
    !finite(state.view.scale) || state.view.scale < 0.01 || state.view.scale > 100_000 ||
    (state.view.rotation !== undefined && !finite(state.view.rotation)) ||
    (!legacy && typeof state.axesVisible !== 'boolean')) throw new Error('Invalid workspace')
  const appearance = state.appearance === undefined ? fallbackAppearance : validateAppearance(state.appearance)
  if (state.appearance !== undefined && !appearance) throw new Error('Invalid project appearance')
  const appearancePreset = state.appearancePreset === undefined && state.appearance === undefined ? fallbackPreset : state.appearancePreset
  if (appearancePreset !== undefined && (typeof appearancePreset !== 'string' || !appearancePreset || appearancePreset.length > 128)) {
    throw new Error('Invalid project preset')
  }
  const document = state.document
  const comments = document.comments
  if (comments !== undefined && (!Array.isArray(comments) || !comments.every(validCanvasComment) ||
    new Set(comments.map(comment => comment.id)).size !== comments.length)) throw new Error('Invalid workspace comments')
  const images = document.images
  if (images !== undefined && (!Array.isArray(images) || !images.every(validCanvasImage) ||
    new Set(images.map(image => image.id)).size !== images.length)) throw new Error('Invalid workspace images')
  return {
    ...(appearance ? { appearance } : {}), ...(appearancePreset ? { appearancePreset: appearancePreset as string } : {}),
    document: {
      source: document.source as string,
      ...(Array.isArray(images) && images.length ? { images } : {}),
      ...(Array.isArray(comments) && comments.length ? { comments } : {}),
      named: readMap(document.named, text, pointInput),
      byLine: readMap(document.byLine, positiveInteger, pointInput),
      namedSliders: readMap(document.namedSliders, text, sliderInput),
      lineSliders: readMap(document.lineSliders, positiveInteger, sliderInput),
      intersections: { pairs: readMap(document.intersections, text, track) },
    },
    attributes: readAttributeSnapshot(state.attributes),
    view: { center: state.view.center, scale: state.view.scale, ...(state.view.rotation ? { rotation: state.view.rotation as number } : {}) },
    axesVisible: legacy ? true : state.axesVisible as boolean,
  }
}

function writeSnapshot(state: WorkspaceSnapshot) {
  const document = state.document
  return {
    document: {
      source: document.source,
      ...(document.images?.length ? { images: document.images } : {}),
      ...(document.comments?.length ? { comments: document.comments } : {}),
      named: [...document.named], byLine: [...document.byLine],
      namedSliders: [...document.namedSliders], lineSliders: [...document.lineSliders],
      intersections: [...document.intersections.pairs],
    },
    attributes: { named: [...state.attributes.named], byLine: [...state.attributes.byLine] },
    view: state.view,
    axesVisible: state.axesVisible ?? true,
    ...(state.appearance ? { appearance: state.appearance } : {}),
    ...(state.appearancePreset ? { appearancePreset: state.appearancePreset } : {}),
  }
}

export function decodeWorkspace(raw: string): WorkspaceState {
  const state: unknown = JSON.parse(raw)
  if (!record(state) || (state.version !== 1 && state.version !== 2)) throw new Error('Invalid workspace version')
  const current = readSnapshot(state, state.version === 1)
  let history: HistoryState<WorkspaceSnapshot> | undefined
  if (state.version === 2 && state.history !== undefined) {
    try {
      const saved = state.history
      if (!record(saved) || !Array.isArray(saved.entries) || saved.entries.length < 1 ||
        saved.entries.length > savedHistoryLimit || !finite(saved.index) || !Number.isInteger(saved.index) ||
        saved.index < 0 || saved.index >= saved.entries.length) throw new Error('Invalid history')
      const entries = saved.entries.map(entry => readSnapshot(entry, false, current.appearance, current.appearancePreset))
      if (JSON.stringify(writeSnapshot(entries[saved.index])) !== JSON.stringify(writeSnapshot(current))) {
        throw new Error('History does not match current workspace')
      }
      history = { entries, index: saved.index }
    } catch { /* A damaged history must not prevent restoring the current workspace. */ }
  }
  let asymptote: WorkspaceState['asymptote']
  if (record(state.asymptote)) {
    try {
      const settings = validateAsymptoteSettings(state.asymptote.settings), a = state.asymptote.attributes
      if (settings && record(a)) asymptote = { settings, attributes: readAttributeSnapshot(a) }
    } catch { /* Ignore damaged export preferences while retaining the drawing. */ }
  }
  const recentColors = Array.isArray(state.recentColors) ? state.recentColors.filter(validColor).slice(0, 12) : []
  const savedFilters = state.renamingFilters
  const renamingFilters = Array.isArray(savedFilters) && savedFilters.every(value => renamingFilterOptions.some(option => option.value === value))
    ? [...new Set<RenamingFilter>(savedFilters)] : undefined
  return { ...current, ...(asymptote ? { asymptote } : {}), ...(renamingFilters ? { renamingFilters } : {}),
    ...(recentColors.length ? { recentColors } : {}), sliderPositions: readMap(state.sliderPositions, positiveInteger, point), ...(history ? { history } : {}) }
}

export function encodeWorkspace(state: WorkspaceState, limit = savedHistoryLimit): string {
  const current = writeSnapshot(state)
  let history: HistoryState<ReturnType<typeof writeSnapshot>> | undefined
  if (state.history && limit > 1) {
    history = { entries: state.history.entries.map(writeSnapshot), index: state.history.index }
    // An in-progress drag may be newer than the last committed history entry.
    if (JSON.stringify(history.entries[history.index]) !== JSON.stringify(current)) {
      history.entries = [...history.entries.slice(0, history.index + 1), current]
      history.index++
    }
    history = trimHistory(history, limit)
  }
  return JSON.stringify({ version: 2, ...current,
    ...(state.renamingFilters ? { renamingFilters: state.renamingFilters } : {}),
    ...(state.asymptote ? { asymptote: { settings: state.asymptote.settings, attributes: {
      named: [...state.asymptote.attributes.named], byLine: [...state.asymptote.attributes.byLine],
    } } } : {}), recentColors: state.recentColors ?? [], sliderPositions: [...state.sliderPositions], ...(history ? { history } : {}) })
}

export interface WorkspacePersistence {
  load(): WorkspaceState | undefined
  save(state: WorkspaceState): void
  pending?(): void
}

export function createWorkspaceStorage(getState: () => WorkspaceState, persistence?: WorkspacePersistence) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function flush() {
    clearTimeout(timer)
    timer = undefined
    try {
      const state = getState()
      if (persistence) { persistence.save(state); return }
      for (const limit of [savedHistoryLimit, 5, 1]) {
        try { window.localStorage.setItem(storageKey, encodeWorkspace(state, limit)); return }
        catch { /* Retry with less history if browser storage is full. */ }
      }
    } catch { /* Keep editing usable if state capture or storage fails. */ }
  }

  window.addEventListener('pagehide', flush)
  return {
    load(): WorkspaceState | undefined {
      try {
        if (persistence) return persistence.load()
        const raw = window.localStorage.getItem(storageKey)
        return raw === null ? undefined : decodeWorkspace(raw)
      } catch {
        // Ignore corrupt data and unsupported versions instead of blocking startup.
        return undefined
      }
    },
    flush,
    schedule() {
      if (disposed) return
      persistence?.pending?.()
      clearTimeout(timer)
      timer = setTimeout(flush, 200)
    },
    dispose() {
      if (disposed) return
      disposed = true
      window.removeEventListener('pagehide', flush)
      flush()
    },
  }
}
