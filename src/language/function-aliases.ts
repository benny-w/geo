/* Built-in alternative names; canonical names identify one function in catalogs. */
export const builtinFunctionAliases: Readonly<Record<string, string>> = {
  Dist: 'Distance',
  LiesOn: 'IsOn',
  LieOnOppositeSidesOf: 'IsSeparated',
  MeasuredAngle: 'DirectedAngle',
}

export function canonicalBuiltinFunction(name: string): string {
  return Object.hasOwn(builtinFunctionAliases, name) ? builtinFunctionAliases[name] : name
}

export function configuredFunctionAliases(custom: Readonly<Record<string, string>>, disabled: readonly string[]): Record<string, string> {
  return Object.fromEntries([
    ...Object.entries(builtinFunctionAliases).filter(([alias]) => !disabled.includes(alias)),
    ...Object.entries(custom).map(([alias, target]) => [alias, canonicalBuiltinFunction(target)]),
  ])
}
