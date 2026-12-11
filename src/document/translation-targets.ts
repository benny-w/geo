/* Resolves translatable objects to their original, unconstrained free-point rows. */
import { definedNames, isStoredPoint, type ProgramLine } from '../language/program'
import { distanceNamePairs } from '../language/distance-shorthand'
import type { ProgramResult } from '../language/types'
import { pointClass } from '../geometry/projective'

export function translationTargets(lines: readonly ProgramLine[], result: ProgramResult): ReadonlyMap<number, readonly number[]> {
  const targets = new Map<number, readonly number[]>()
  const points = new Map<string, number>()
  const shapes = new Map<string, readonly number[]>()
  const expressions = new Map(lines.map(line => [line.row, line.statement?.expression]))
  for (const line of lines) {
    const value = result.lineValues.get(line.row)
    const expression = line.statement?.expression
    if (!value || !expression || result.inversionHandles?.has(line.row)) continue
    let origins: readonly number[] | undefined
    if (value.kind === 'point') {
      if(value.point.cp && pointClass(value.point.cp)==='nonreal') continue
      const origin = result.editablePoints.get(line.row)
      const definition = origin === undefined ? undefined : expressions.get(origin)
      if (origin !== undefined && !result.pointInputs.get(origin)?.locked && !result.restrictedPoints.has(origin) && definition && (!isStoredPoint(definition) ||
        definition.kind === 'call' && (definition.arguments.length === 0 || definition.name==='CP'))) {
        const infinity=value.point.cp&&pointClass(value.point.cp)==='infinite'
        origins = infinity?undefined:[origin]
        if (line.name) points.set(line.name, infinity?0:origin)
      }
    } else if (value.kind === 'curve' || value.kind === 'polygon' || value.kind === 'region') {
      if (expression.kind === 'variable') {
        origins = shapes.get(expression.name)
        if (!result.variables.has(expression.name)) {
          const pair = distanceNamePairs(expression.name).find(pair => pair.every(name => points.has(name)))
          if (pair) origins = [...new Set(pair.map(name => points.get(name)!).filter(row=>row!==0))]
        }
      } else if (expression.kind === 'binary' && expression.implicit &&
        expression.left.kind === 'variable' && expression.right.kind === 'variable') {
        const first = points.get(expression.left.name), second = points.get(expression.right.name)
        if (first !== undefined && second !== undefined) origins = [...new Set([first, second].filter(row=>row!==0))]
      } else if (expression.kind === 'call' && ['Line', 'Segment', 'Ray', 'Polygon', 'Triangle', 'Region', 'RegularPolygon', 'RegularPolygonByCenter'].includes(expression.name)) {
        const inputs = expression.name === 'RegularPolygon' || expression.name === 'RegularPolygonByCenter' ?
          expression.arguments.slice(0, 2) : expression.arguments
        const vertices = inputs.map(argument => argument.kind === 'variable' ? points.get(argument.name) : undefined)
        if (vertices.length && vertices.every((row): row is number => row !== undefined)) origins = [...new Set(vertices.filter(row=>row!==0))]
      }
      // Polygon outputs remain parts of the same movable construction, including aliases.
      if (origins) for (const name of definedNames(line)) shapes.set(name, origins)
    }
    if (origins) targets.set(line.row, origins)
  }
  return targets
}
