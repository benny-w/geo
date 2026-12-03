/* Shared identifier syntax. Braced scripts distinguish decorated names from powers. */
const plain = "[A-Za-z_][A-Za-z_0-9']*"
const bracedScript = '[_^]\\{[A-Za-z_0-9]+\\}'
export const namePattern = `(?:${plain}?${bracedScript}(?:${bracedScript}|[_^][A-Za-z0-9]|')*|${plain})`
export const nameAtStart = new RegExp(`^${namePattern}`)
export const assignmentPrefix = new RegExp(`^\\s*${namePattern}\\s*=\\s*`)
export const assignmentTargets = new RegExp(`^\\s*(${namePattern}(?:\\s*,\\s*${namePattern})*)\\s*=(?!=)`)
// Include unfinished scripts so reference renames can wait for a valid name.
export const definitionPattern = /^(\s*)([A-Za-z_][A-Za-z_0-9{}^']*)?(\s*=(?!=)[\s\S]*)$/
export const namedReference = new RegExp(`^name:${namePattern}$`)
