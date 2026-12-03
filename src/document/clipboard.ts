/* Copies dependency-complete source and stored inputs; prepares collision-free pastes. */
import type { DocumentSnapshot, SliderInput } from './model'
import type { ProgramResult } from '../language/types'
import { languagePreferences } from '../language/preferences'
import { reservedNames } from '../language/builtins'
import { assignmentNames } from '../language/parser'
import { renameSymbols } from '../language/rename'
import { parseProgram } from '../language/program'
import { isRestriction } from '../language/restrictions'
import { remapConstructionHistory } from '../language/clipboard-history'

export interface DocumentFragment { document: DocumentSnapshot; rows: readonly number[]; pointNames?: readonly string[] }

export function copyDocument(state: DocumentSnapshot, result: ProgramResult, selected: ReadonlySet<number>) {
  const source = state.source.split('\n')
  const included = new Set([...selected].filter(row => source[row - 1]?.trim()))
  const pending = [...included]
  const restrictions = parseProgram(state.source, true).filter(line => line.statement && isRestriction(line.statement.expression))
  while (pending.length) {
    const row = pending.pop()!
    for (const dependency of result.dependencyGraph.dependencies.get(row) ?? []) {
      if (!included.has(dependency)) { included.add(dependency); pending.push(dependency) }
    }
    // Keep restrictions attached to copied editable points, including their dependencies.
    if (result.restrictedPoints.has(row)) {
      const names = assignmentNames(source[row - 1])
      for (const command of restrictions) {
        const expression = command.statement!.expression
        const target = expression.kind === 'call' ? expression.arguments[0] : undefined
        if (target?.kind === 'variable' && names.includes(target.name) && !included.has(command.row)) {
          included.add(command.row); pending.push(command.row)
        }
      }
    }
  }
  const rows = [...included].sort((a, b) => a - b)
  const mapping = new Map(rows.map((row, index) => [row, index + 1]))
  const names = new Set(rows.flatMap(row => assignmentNames(source[row - 1])))
  const named = new Map([...state.named].filter(([name]) => names.has(name)))
  const namedSliders = new Map([...state.namedSliders].filter(([name]) => names.has(name)))
  return { mapping, fragment: {
    document: {
      source: rows.map(row => source[row - 1]).join('\n'), named, namedSliders,
      byLine: new Map([...state.byLine].flatMap(([row, input]) => mapping.has(row) ? [[mapping.get(row)!, input]] : [])),
      lineSliders: new Map([...state.lineSliders].flatMap(([row, input]) => mapping.has(row) ? [[mapping.get(row)!, input]] : [])),
      intersections: remapConstructionHistory(state.intersections, new Map([...names].map(name => [name, name])), mapping),
    }, rows: [...selected].flatMap(row => mapping.has(row) ? [mapping.get(row)!] : []),
    pointNames: [...result.variables].flatMap(([name, value]) => value.kind === 'point' && names.has(name) ? [name] : []),
  } satisfies DocumentFragment }
}

export function preparePaste(current: DocumentSnapshot, fragment: DocumentFragment) {
  const incoming = fragment.document
  const definitions = incoming.source.split('\n').flatMap(assignmentNames)
  const occupied = new Set([...reservedNames, ...Object.keys(languagePreferences.aliases), ...current.source.split('\n').flatMap(assignmentNames)])
  const used = new Set([...occupied, ...definitions])
  const names = new Map<string, string>()
  for (const name of definitions) {
    if (!occupied.has(name)) { names.set(name, name); continue }
    const base = name.replace(/_\{\d+\}$/, '')
    let index = 1, next: string
    do { next = `${base}_{${index++}}` } while (used.has(next))
    used.add(next)
    names.set(name, next)
  }
  const pointNames = new Set(fragment.pointNames ?? incoming.named.keys())
  // Literal/fixed point names also participate in distance shorthand.
  const source = renameSymbols(incoming.source, new Map([...names].filter(([before, after]) => before !== after)), pointNames)
  const separator = current.source && !current.source.endsWith('\n') ? '\n' : ''
  const prefix = current.source + separator
  const offset = prefix ? prefix.split('\n').length - 1 : 0
  const mapping = new Map(source.split('\n').map((_, index) => [index + 1, offset + index + 1]))
  const named = new Map(current.named), byLine = new Map(current.byLine)
  const namedSliders = new Map(current.namedSliders), lineSliders = new Map(current.lineSliders)
  for (const [name, input] of incoming.named) named.set(names.get(name) ?? name, input)
  for (const [row, input] of incoming.byLine) byLine.set(mapping.get(row)!, input)
  let nextId = Math.max(0, ...[...current.namedSliders.values(), ...current.lineSliders.values()].map(input => input.id))
  const sliderInputs = new Map<number, SliderInput>()
  for (const [row, input] of incoming.lineSliders) {
    const next = { id: ++nextId, value: input.value }
    lineSliders.set(mapping.get(row)!, next)
    sliderInputs.set(input.id, next)
  }
  for (const [name, input] of incoming.namedSliders) {
    namedSliders.set(names.get(name) ?? name, sliderInputs.get(input.id) ?? { id: ++nextId, value: input.value })
  }
  return { names, mapping, rows: fragment.rows.map(row => mapping.get(row)!).filter(Boolean), document: {
    ...current, source: prefix + source, named, byLine, namedSliders, lineSliders,
    intersections: { pairs: new Map([...current.intersections.pairs, ...remapConstructionHistory(incoming.intersections, names, mapping).pairs]) },
  } satisfies DocumentSnapshot }
}
