/* Identity, naming, and collection rules shared by both preset libraries. */
export interface PresetIdentity { id: string; name: string }
export const presetNameLimit = 80
export const presetLibraryLimit = 100

export function presetNameError(name: string, entries: readonly PresetIdentity[], exceptId?: string): string | undefined {
  const label = name.trim()
  if (!label) return 'Enter a preset name.'
  if (label.length > presetNameLimit) return `Use at most ${presetNameLimit} characters.`
  if (entries.some(entry => entry.id !== exceptId && entry.name.toLowerCase() === label.toLowerCase())) {
    return 'A preset with that name already exists.'
  }
}

export function uniquePresetName(baseName: string, entries: readonly Pick<PresetIdentity, 'name'>[]): string {
  const names = new Set(entries.map(entry => entry.name.toLowerCase()))
  const base = baseName.slice(0, presetNameLimit)
  let name = base
  for (let index = 2; names.has(name.toLowerCase()); index++) {
    const suffix = ` ${index}`
    name = `${base.slice(0, presetNameLimit - suffix.length)}${suffix}`
  }
  return name
}

export function validatePresetLibrary<T extends object>(value: unknown, builtins: readonly PresetIdentity[],
  parse: (entry: Record<string, unknown>) => T | undefined): (PresetIdentity & T)[] | undefined {
  if (!Array.isArray(value) || value.length > presetLibraryLimit) return
  const entries: PresetIdentity[] = [...builtins], ids = new Set(builtins.map(entry => entry.id))
  const result: (PresetIdentity & T)[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id.startsWith('custom:') ||
      entry.id.length > 128 || typeof entry.name !== 'string' || ids.has(entry.id) || presetNameError(entry.name, entries)) return
    const data = parse(entry)
    if (!data) return
    const identity = { id: entry.id, name: entry.name.trim() }
    ids.add(identity.id); entries.push(identity)
    result.push({ ...identity, ...data })
  }
  return result
}
