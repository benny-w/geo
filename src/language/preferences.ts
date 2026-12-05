/* Language preferences shared by parsing and reserved-name validation. */
import { builtinFunctionAliases, builtinAliasName, configuredFunctionAliases, functionAlias } from './function-aliases'
import { builtinFunctionName } from './function-catalog'

export const languagePreferences = {
  bracketPreview: true,
  requireClosedRestrict: true,
  aliases: configuredFunctionAliases({}, []) as Readonly<Record<string, string>>,
}

export function canonicalFunction(name: string): string {
  const target = functionAlias(name, languagePreferences.aliases)
  if (target) {
    // Retain constructor-specific diagnostics for enabled default aliases.
    const builtinAlias = builtinAliasName(name)
    if (builtinAlias && builtinFunctionAliases[builtinAlias] === target) return builtinAlias
    return builtinFunctionName(target) ?? target
  }
  return builtinFunctionName(name) ?? builtinAliasName(name) ?? name
}
