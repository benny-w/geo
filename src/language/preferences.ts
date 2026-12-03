/* Language preferences shared by parsing and reserved-name validation. */
import { builtinFunctionAliases, configuredFunctionAliases } from './function-aliases'

export const languagePreferences = {
  bracketPreview: true,
  requireClosedRestrict: true,
  aliases: configuredFunctionAliases({}, []) as Readonly<Record<string, string>>,
}

export function canonicalFunction(name: string): string {
  if (!Object.hasOwn(languagePreferences.aliases, name)) return name
  const target = languagePreferences.aliases[name]
  // Retain constructor-specific diagnostics for the default spellings.
  return Object.hasOwn(builtinFunctionAliases, name) && builtinFunctionAliases[name] === target ? name : target
}
