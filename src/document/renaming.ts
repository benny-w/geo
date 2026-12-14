/* Recognizes edits to a definition name, retaining identity while its name is empty or occupied. */
import { isReservedName } from '../language/builtins'
import { assignmentNames } from '../language/parser'
import { renameReferences, renameSymbols, renameVariableReferences } from '../language/rename'
import { definitionPattern, nameAtStart } from '../language/names'
import { changedRange, type SourceEdit } from './input-history'

interface DefinitionRename { source: string; previous: string; next: string }
interface RenameTarget { row: number; side?: string }
export interface ObjectRename extends RenameTarget { name: string }
export interface ObjectRenameConflict { requested: RenameTarget; conflicting?: RenameTarget }

// Validate final assignments before rewriting references so occupied names can be swapped.
export function prepareObjectRenames(source: string, edits: readonly ObjectRename[], points: ReadonlySet<string>,
  onConflict?: (conflict: ObjectRenameConflict) => void) {
  const rows = source.split('\n')
  const assignments = rows.map(assignmentNames)
  const original = new Set(assignments.flat())
  const replacements = new Map<string, string>()
  const promotions = new Map<number, string>()
  const changedRows = new Set<number>()
  const changes: ObjectRename[] = []
  const describe = ({ row, side }: ObjectRename) => {
    const name = side ?? assignments[row - 1]?.at(-1)
    return name ? `“${name}”` : `the object on line ${row}`
  }
  const cannotRename = (edit: ObjectRename) => `Cannot rename ${describe(edit)} to “${edit.name}”.`
  for (const { row, name, side } of edits) {
    const next = name.trim()
    if (!next || nameAtStart.exec(next)?.[0] !== next) return 'Enter a valid object name.'
    if (isReservedName(next)) return `${cannotRename({ row, name: next, side })} That name is reserved.`
    const names = assignments[row - 1]
    if (!names) return 'This object is no longer available.'
    // A polygon's final assignment names its region.
    const previous = side ?? names.at(-1)
    if (side && !names.slice(0, -1).includes(side)) return 'This object is no longer available.'
    if (previous === next) continue
    if (previous) replacements.set(previous, next)
    else promotions.set(row, next)
    changes.push({ row, name: next, side })
    changedRows.add(row)
  }
  if (!changes.length) return { source, changes, replacements, promotions }
  const counts = new Map<string, number>()
  for (const name of [...assignments.flat().map(name => replacements.get(name) ?? name), ...promotions.values()]) {
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  for (const change of changes) {
    const { name } = change
    if (counts.get(name)! <= 1) continue
    const occupiedRow = replacements.has(name) ? 0 : assignments.findIndex(names => names.includes(name)) + 1
    if (occupiedRow) {
      const side = assignments[occupiedRow - 1].at(-1) === name ? undefined : name
      onConflict?.({ requested: change, conflicting: { row: occupiedRow, side } })
      return `${cannotRename(change)} That name is already in use on line ${occupiedRow}.`
    }
    const other = changes.find(edit => edit !== change && edit.name === name)
    onConflict?.({ requested: change, conflicting: other })
    return other ? `${cannotRename(change)} That name was also requested for ${describe(other)}.`
      : `${cannotRename(change)} That name is already in use.`
  }
  // Dangling references to newly introduced names must not acquire the renamed objects.
  const introduced = new Map(changes.filter(({ name }) => !original.has(name)).map(({ name }) => [name, '']))
  const references = renameVariableReferences(source, introduced, points).split('\n')
  const referenceRow = [...changedRows].find(row => references[row - 1] !== rows[row - 1])
  if (referenceRow !== undefined) {
    const conflict = changes.find(({ name }) => introduced.has(name) &&
      renameVariableReferences(source, new Map([[name, '']]), points).split('\n')[referenceRow - 1] !== rows[referenceRow - 1])
    if (conflict) onConflict?.({ requested: conflict })
    return conflict ? `${cannotRename(conflict)} That name is already referenced on line ${referenceRow}.`
      : `A new name is already referenced on line ${referenceRow}.`
  }
  const commented = rows.map((text, index) => references[index] === text ? text : text.replace(/^(\s*)/, '$1// '))
  const renamed = renameSymbols(commented.join('\n'), replacements, points).split('\n')
  for (const [row, name] of promotions) renamed[row - 1] = renamed[row - 1].replace(/^(\s*)/, `$1${name} = `)
  return { source: renamed.join('\n'), changes, replacements, promotions }
}

function definition(source: string) {
  const match = source.match(definitionPattern)
  if (!match) return undefined
  const name = match[2] ?? ''
  return { name, valid: nameAtStart.exec(name)?.[0] === name,
    start: match[1].length, tail: match[1] + match[3] }
}

export function createDefinitionRenamer() {
  let pending: { source: string; row: number; name: string; start: number; points?: ReadonlySet<string> } | undefined
  return {
    reset() { pending = undefined },
    rename(previous: string, source: string, edit?: SourceEdit, pointNames?: ReadonlySet<string>): DefinitionRename | undefined {
      const retained = pending?.source === previous ? pending : undefined
      const points = retained?.points ?? pointNames
      pending = undefined
      // The editor adds an empty final row that GUI construction source may omit.
      // Ignore trailing empty rows when identifying the edit, keeping source intact.
      const beforeSource = previous.replace(/\n+$/, ''), afterSource = source.replace(/\n+$/, '')
      edit ??= changedRange(beforeSource, afterSource)
      const before = beforeSource.split('\n'), after = afterSource.split('\n')
      if (before.length !== after.length) return
      const changed = before.flatMap((text, row) => text === after[row] ? [] : [row])
      if (changed.length !== 1) return
      const row = changed[0]
      const old = definition(before[row]), next = definition(after[row])
      if (!old || !next || old.name === next.name || old.tail !== next.tail) return
      const offset = before.slice(0, row).reduce((sum, text) => sum + text.length + 1, 0)
      // Whole-line replacements and changes to the expression are ordinary edits.
      const start = old.name ? old.start : retained?.start ?? old.start
      if (edit.start < offset + start || edit.end > offset + start + old.name.length) return
      const name = retained?.row === row ? retained.name : old.valid ? old.name : ''
      if (!name || isReservedName(name)) return
      const otherNames = before.flatMap((text, index) => index === row ? [] : assignmentNames(text))
      if (otherNames.includes(name)) return
      if (!next.valid || isReservedName(next.name) || otherNames.includes(next.name) ||
        renameReferences(source, next.name, name, points) !== source) {
        pending = { source, row, name, start: next.name ? next.start : start, points }
        return
      }
      return { source: renameReferences(source, name, next.name, points), previous: name, next: next.name }
    },
  }
}
