/* Named appearance templates; saved projects retain independent copies of their defaults. */
import { appearancePresets, validateAppearance, type AppearanceSettings } from '../presentation/appearance-defaults'

export interface AppearancePreset { id: string; name: string; appearance: AppearanceSettings }
export interface ListedPreset extends AppearancePreset { builtin: boolean }

export function sameAppearance(first: AppearanceSettings, second: AppearanceSettings): boolean {
  return (Object.keys(appearancePresets.Classic) as (keyof AppearanceSettings)[]).every(key => first[key] === second[key])
}

export function listPresets(custom: readonly AppearancePreset[]): ListedPreset[] {
  return [
    ...Object.entries(appearancePresets).map(([name, appearance]) => ({ id: `builtin:${name}`, name, appearance, builtin: true })),
    ...custom.map(preset => ({ ...preset, builtin: false })),
  ]
}

export function validateCustomPresets(value: unknown): AppearancePreset[] | undefined {
  if (!Array.isArray(value) || value.length > 100) return
  const ids = new Set(listPresets([]).map(preset => preset.id))
  const names = new Set(Object.keys(appearancePresets).map(name => name.toLowerCase()))
  const result: AppearancePreset[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id.startsWith('custom:') ||
      entry.id.length > 128 || typeof entry.name !== 'string') return
    const name = entry.name.trim()
    const appearance = validateAppearance(entry.appearance)
    if (!name || name.length > 80 || names.has(name.toLowerCase()) || ids.has(entry.id) || !appearance) return
    ids.add(entry.id); names.add(name.toLowerCase())
    result.push({ id: entry.id, name, appearance })
  }
  return result
}
