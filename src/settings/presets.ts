/* Named appearance templates; saved projects retain independent copies of their defaults. */
import { appearancePresets, validateAppearance, type AppearanceSettings } from '../presentation/appearance-defaults'
import { validatePresetLibrary } from './preset-library'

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
  return validatePresetLibrary(value, listPresets([]), entry => {
    const appearance = validateAppearance(entry.appearance)
    return appearance ? { appearance } : undefined
  })
}
