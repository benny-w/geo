/* Browser-wide preferences, validation, and subscriptions; no DOM dependencies. */
import { functionNames, isReservedBuiltinName } from '../language/builtins'
import { builtinFunctionName } from '../language/function-catalog'
import { languagePreferences } from '../language/preferences'
import { builtinFunctionAliases, canonicalBuiltinFunction, configuredFunctionAliases } from '../language/function-aliases'
import { defaultShortcuts, previousDefaultShortcuts, legacyDefaultShortcuts, shortcutTarget, normalizeShortcut, type Shortcut } from './shortcuts'
import { appearancePresets, validateAppearance, type AppearanceSettings } from '../presentation/appearance-defaults'
import { listPresets, sameAppearance, validateCustomPresets, type AppearancePreset } from './presets'
import { defaultToolbar, toolbarButton, upgradeDefaultToolbar, validateToolbar, type ToolbarSection } from './toolbar'
import { defaultAsymptoteDefaults, validateAsymptoteDefaults, listAsymptotePresets, sameAsymptoteDefaults, validateAsymptotePresets, type AsymptoteDefaults, type AsymptotePreset } from './asymptote'
import type { AttributeTarget } from '../presentation/attribute-store'
export { appearancePresets, type AppearanceSettings } from '../presentation/appearance-defaults'
export type CurveOverlapStyle = 'bands' | 'blend' | 'layered'
export type LabelDefaults = Record<AttributeTarget['kind'], 'style' | 'show' | 'hide'>

const beforeRenamingWizard = defaultShortcuts.filter(item => item.tool !== 'action:renaming')

export interface Settings {
  asymptote: AsymptoteDefaults
  customAsymptotePresets: AsymptotePreset[]
  defaultAsymptotePresetId?: string
  appearance: AppearanceSettings
  customPresets: AppearancePreset[]
  defaultPresetId?: string
  editor: { selectOnFocus: boolean; suggestions: boolean; bracketPreview: boolean; requireClosedRestrict: boolean; renameReferences: boolean; shadeAnnotations: boolean }
  memory: { deletedNames: boolean; lineHistory: boolean }
  canvas: { curveOverlap: CurveOverlapStyle; returnToSelect: boolean; wheelZoom: boolean; zoomSpeed: number; labelDragging: boolean; autoAngleSize: boolean; constructionPreview: boolean; snapCurves: boolean; snapIntersections: boolean; snapRadius: number; tooltips: boolean }
  labels: LabelDefaults
  shortcuts: Shortcut[]
  aliases: Record<string, string>
  disabledBuiltinAliases: string[]
  toolbar: ToolbarSection[]
}

export function defaultSettings(): Settings {
  return { asymptote: defaultAsymptoteDefaults(), customAsymptotePresets: [], defaultAsymptotePresetId: 'builtin:Default',
    appearance: { ...appearancePresets.Sketch }, customPresets: [],
    editor: { selectOnFocus: true, suggestions: true, bracketPreview: true, requireClosedRestrict: true, renameReferences: true, shadeAnnotations: false },
    memory: { deletedNames: true, lineHistory: true },
    canvas: { curveOverlap: 'bands', returnToSelect: false, wheelZoom: true, zoomSpeed: 1, labelDragging: true, autoAngleSize: true, constructionPreview: true, snapCurves: true, snapIntersections: true, snapRadius: 6, tooltips: true },
    labels: { point: 'style', curve: 'style', region: 'style', polygon: 'style', slider: 'style', angle: 'hide', measurement: 'hide' },
    shortcuts: defaultShortcuts.map(value => ({ ...value })), aliases: {}, disabledBuiltinAliases: [], toolbar: defaultToolbar(),
  }
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
export function aliasError(aliases: Record<string, string>): string | undefined {
  const seen = new Set<string>()
  for (const [alias, name] of Object.entries(aliases)) {
    if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(alias)) return `Invalid alias: ${alias}`
    if (isReservedBuiltinName(alias)) return `${alias} is already reserved.`
    if (seen.has(alias.toLowerCase())) return `Duplicate alias: ${alias}`
    seen.add(alias.toLowerCase())
    if (!functionNames.includes(name) && !builtinFunctionName(canonicalBuiltinFunction(name))) return `Unknown function: ${name}`
  }
}

export function validateSettings(value: unknown): Settings | undefined {
  if (!record(value)) return
  const next = defaultSettings()
  if (value.asymptote !== undefined) {
    const defaults = validateAsymptoteDefaults(value.asymptote)
    if (!defaults) return
    next.asymptote = defaults
  }
  const exportPresets = validateAsymptotePresets(value.customAsymptotePresets === undefined ? [] : value.customAsymptotePresets)
  if (!exportPresets) return
  next.customAsymptotePresets = exportPresets
  next.defaultAsymptotePresetId = undefined
  if (value.defaultAsymptotePresetId !== undefined) {
    if (typeof value.defaultAsymptotePresetId !== 'string') return
    const preset = listAsymptotePresets(exportPresets).find(preset => preset.id === value.defaultAsymptotePresetId)
    if (!preset) return
    if (sameAsymptoteDefaults(preset.defaults, next.asymptote)) next.defaultAsymptotePresetId = preset.id
  }
  for (const section of ['editor', 'memory', 'canvas'] as const) {
    const input = value[section]
    if (!record(input)) return
    const target = next[section] as unknown as Record<string, unknown>
    for (const [key, fallback] of Object.entries(target)) {
      const item = Object.hasOwn(input, key) ? input[key] : fallback
      if (typeof item !== typeof fallback || typeof item === 'number' && !Number.isFinite(item)) return
      target[key] = item
    }
  }
  const labels = value.labels
  if (labels !== undefined) {
    if (!record(labels)) return
    for (const kind of Object.keys(next.labels) as (keyof LabelDefaults)[]) {
      if (!Object.hasOwn(labels, kind)) continue
      const mode = labels[kind]
      if (mode !== 'style' && mode !== 'show' && mode !== 'hide') return
      next.labels[kind] = mode
    }
  } else if (record(value.canvas) && value.canvas.measurementLabels !== undefined) {
    if (typeof value.canvas.measurementLabels !== 'boolean') return
    if (value.canvas.measurementLabels) next.labels.angle = next.labels.measurement = 'style'
  }
  const appearance = validateAppearance(value.appearance)
  if (!appearance) return
  next.appearance = appearance
  const customPresets = validateCustomPresets(value.customPresets === undefined ? [] : value.customPresets)
  if (!customPresets) return
  next.customPresets = customPresets
  if (value.defaultPresetId !== undefined) {
    if (typeof value.defaultPresetId !== 'string') return
    const selected = listPresets(customPresets).find(preset => preset.id === value.defaultPresetId)
    if (!selected) return
    if (sameAppearance(selected.appearance, appearance)) next.defaultPresetId = selected.id
  }
  const c = next.canvas
  if (!['bands', 'blend', 'layered'].includes(c.curveOverlap)) return
  if (c.zoomSpeed < 0.2 || c.zoomSpeed > 3 || c.snapRadius < 2 || c.snapRadius > 20) return
  if (!record(value.aliases) || Object.values(value.aliases).some(item => typeof item !== 'string')) return
  const aliases = Object.fromEntries(Object.entries(value.aliases)) as Record<string, string>
  if (aliasError(aliases)) return
  next.aliases = Object.fromEntries(Object.entries(aliases).map(([alias, target]) =>
    [alias, builtinFunctionName(canonicalBuiltinFunction(target))!]))
  const disabled = value.disabledBuiltinAliases === undefined ? [] : value.disabledBuiltinAliases
  if (!Array.isArray(disabled) || disabled.some(alias => typeof alias !== 'string' || !Object.hasOwn(builtinFunctionAliases, alias)) ||
    new Set(disabled).size !== disabled.length) return
  next.disabledBuiltinAliases = [...disabled]
  const toolbar = validateToolbar(value.toolbar === undefined ? defaultToolbar() : value.toolbar)
  if (!toolbar) return
  next.toolbar = toolbar
  if (!Array.isArray(value.shortcuts)) return
  const seen = new Set<string>()
  next.shortcuts = []
  for (const item of value.shortcuts) {
    if (!record(item) || typeof item.keys !== 'string' || typeof item.tool !== 'string') return
    const tool = shortcutTarget(item.tool) ?? toolbarButton(item.tool)
    const keys = normalizeShortcut(item.keys)
    if (!tool || !keys || seen.has(keys)) return
    seen.add(keys)
    next.shortcuts.push({ keys, tool: tool.id })
  }
  const renameKeyDefaults = [defaultShortcuts, beforeRenamingWizard].flatMap(defaults => ['f2', 'o'].map(keys =>
    defaults.map(item => item.tool === 'action:rename' ? { ...item, keys } : item)))
  if ([legacyDefaultShortcuts, previousDefaultShortcuts, ...renameKeyDefaults]
    .some(defaults => JSON.stringify(next.shortcuts) === JSON.stringify(defaults))) next.shortcuts = defaultShortcuts.map(item => ({ ...item }))
  return next
}

let current = defaultSettings()
const subscribers = new Set<(next: Settings, previous: Settings) => void>()
export function getSettings(): Readonly<Settings> { return current }
export function updateSettings(value: Settings): boolean {
  const next = validateSettings(value)
  if (!next) return false
  const previous = current
  current = next
  Object.assign(languagePreferences, { bracketPreview: next.editor.bracketPreview, requireClosedRestrict: next.editor.requireClosedRestrict,
    aliases: configuredFunctionAliases(next.aliases, next.disabledBuiltinAliases) })
  for (const subscriber of subscribers) subscriber(next, previous)
  return true
}
export function subscribeSettings(callback: (next: Settings, previous: Settings) => void): () => void {
  subscribers.add(callback)
  return () => { subscribers.delete(callback) }
}
export const settingsStorageKey = 'geometry-settings-v1'
const settingsVersion = 7
export function loadSettings(storage: Pick<Storage, 'getItem'>): void {
  try {
    const saved = JSON.parse(storage.getItem(settingsStorageKey) ?? 'null')
    if ([1, 2, 3, 4, 5, 6, settingsVersion].includes(saved?.version)) {
      const validated = validateSettings(saved.settings)
      if (validated) {
        if (saved.version < 5) validated.toolbar = upgradeDefaultToolbar(validated.toolbar, saved.version === 1, saved.version < 3)
        const previousDefaults = previousDefaultShortcuts.filter(item => item.tool !== 'command:Restrict')
        const shortcuts = JSON.stringify(validated.shortcuts)
        if (saved.version < 4 && shortcuts === JSON.stringify(previousDefaults) ||
          saved.version < settingsVersion && shortcuts === JSON.stringify(beforeRenamingWizard)) {
          validated.shortcuts = defaultShortcuts.map(item => ({ ...item }))
        }
        updateSettings(validated)
      }
    }
  } catch { /* Unavailable or damaged preferences use defaults. */ }
}
export function saveSettings(storage: Pick<Storage, 'setItem'>): boolean {
  try { storage.setItem(settingsStorageKey, JSON.stringify({ version: settingsVersion, settings: current })); return true }
  catch { return false }
}
