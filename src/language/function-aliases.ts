/* Built-in alternative names; canonical names identify one function in catalogs. */
export const builtinFunctionAliases: Readonly<Record<string, string>> = {
  Dist: 'Distance',
  LiesOn: 'IsOn',
  LieOnOppositeSidesOf: 'IsSeparated',
  MeasuredAngle: 'DirectedAngle',
}

const aliasNames = new Map(Object.keys(builtinFunctionAliases).map(name => [name.toLowerCase(), name]))
export function builtinAliasName(name: string): string | undefined { return aliasNames.get(name.toLowerCase()) }

// Preferences replace alias tables as a unit, so parsed calls share one lookup.
const lookups = new WeakMap<Readonly<Record<string, string>>, ReadonlyMap<string, string>>()
export function functionAlias(name: string, aliases: Readonly<Record<string, string>>): string | undefined {
  let lookup = lookups.get(aliases)
  if (!lookup) {
    lookup = new Map(Object.entries(aliases).map(([alias, target]) => [alias.toLowerCase(), target]))
    lookups.set(aliases, lookup)
  }
  return lookup.get(name.toLowerCase())
}

export function canonicalBuiltinFunction(name: string): string {
  return functionAlias(name, builtinFunctionAliases) ?? name
}

export function configuredFunctionAliases(custom: Readonly<Record<string, string>>, disabled: readonly string[]): Record<string, string> {
  const customNames = new Set(Object.keys(custom).map(name => name.toLowerCase()))
  return Object.fromEntries([
    ...Object.entries(builtinFunctionAliases).filter(([alias]) => !disabled.includes(alias) && !customNames.has(alias.toLowerCase())),
    ...Object.entries(custom).map(([alias, target]) => [alias, canonicalBuiltinFunction(target)]),
  ])
}
