/* Recognizes edits to a definition name, retaining identity while its name is empty or occupied. */
import { isReservedName } from '../language/builtins'
import { assignmentNames } from '../language/parser'
import { renameReferences } from '../language/rename'
import { definitionPattern, nameAtStart } from '../language/names'
import { changedRange, type SourceEdit } from './input-history'

interface DefinitionRename { source: string; previous: string; next: string }

// Explicit renames validate the entire name before changing source or stored inputs.
export function prepareObjectRename(source: string, row: number, next: string, points: ReadonlySet<string>) {
  next = next.trim()
  if (!next || nameAtStart.exec(next)?.[0] !== next) return 'Enter a valid object name.'
  if (isReservedName(next)) return 'This name is reserved.'
  const rows = source.split('\n')
  const text = rows[row - 1]
  if (text === undefined) return 'This object is no longer available.'
  const names = assignmentNames(text)
  // A polygon's final assignment names its region; side outputs share the row.
  const previous = names.at(-1)
  if (names.slice(0, -1).includes(next) || rows.some((text, index) => index !== row - 1 && assignmentNames(text).includes(next))) {
    return 'This name is already in use.'
  }
  const references = next === previous ? rows.map(() => false) :
    renameReferences(source, next, previous ?? '', points).split('\n').map((text, index) => text !== rows[index])
  // The target itself must remain active; commenting it would remove the object.
  if (references[row - 1]) {
    return 'This name is already referenced.'
  }
  const start = previous ? text.slice(0, text.indexOf('=')).lastIndexOf(previous) : text.length - text.trimStart().length
  const offset = rows.slice(0, row - 1).reduce((sum, text) => sum + text.length + 1, 0)
  const edit = { start: offset + start, end: offset + start + (previous?.length ?? 0) }
  rows[row - 1] = text.slice(0, start) + (previous ? next : `${next} = `) + text.slice(start + (previous?.length ?? 0))
  const definitionSource = rows.join('\n')
  // Retain the single definition edit for input/appearance history reconciliation.
  // Dangling references to the reused name must not acquire the renamed object.
  const commentedSource = rows.map((text, index) => references[index]
    ? text.replace(/^(\s*)/, '$1// ') : text).join('\n')
  return { previous, next, edit, definitionSource,
    source: previous ? renameReferences(commentedSource, previous, next, points) : commentedSource }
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
