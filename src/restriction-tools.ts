/* Structured restriction choices and source builders; no evaluation or UI state. */
import type { CommandField, CommandPlan, CommandInputState } from './construction-tools'
import { functionOverloads } from './language/signatures'

export const restrictionComparisons = [
  ['==', '='], ['!=', '≠'], ['<', '<'], ['<=', '≤'], ['>', '>'], ['>=', '≥'],
] as const

export interface RestrictionDefinition {
  group: 'Measurements' | 'Geometry' | 'Advanced'
  kind: 'numeric' | 'predicate' | 'custom'
  condition(values: readonly (readonly string[])[], comparison: string): string
  describe(values: readonly (readonly string[])[], comparison: string): string
}

export interface RestrictionInput {
  choosing: boolean
  comparison: string
  negated: boolean
}

const target: CommandField = { kind: 'object', type: 'Point', label: 'Point to adjust' }
const object = (type: string, label: string): CommandField => ({ kind: 'object', type, label })
const expression = (label: string): CommandField => ({ kind: 'equation', type: 'Expression', label })
const reference = (values: readonly (readonly string[])[], index: number) => values[index]?.[0] ?? '…'
const symbol = (comparison: string) => restrictionComparisons.find(([operator]) => operator === comparison)?.[1] ?? '='

function plan(label: string, fields: CommandField[], restriction: RestrictionDefinition): CommandPlan {
  return { label, fields: [target, ...fields], restriction,
    arguments: values => [values[0][0], restriction.condition(values, '==')] }
}

export function restrictionPlans(): CommandPlan[] {
  const plans: CommandPlan[] = []
  function measurement(label: string, fields: CommandField[], left: (values: readonly (readonly string[])[]) => string) {
    const right = (values: readonly (readonly string[])[]) => reference(values, fields.length + 1)
    plans.push(plan(label, [...fields, expression('Value or expression')], {
      group: label === 'Compare expressions' ? 'Advanced' : 'Measurements', kind: 'numeric',
      condition: (values, comparison) => `${left(values)} ${comparison} (${right(values)})`,
      describe: (values, comparison) => `${left(values)} ${symbol(comparison)} ${right(values)}`,
    }))
  }
  for (const axis of ['x', 'y']) measurement(`${axis.toUpperCase()} coordinate`, [object('Point', 'Coordinate point')], values => `${reference(values, 1)}.${axis}`)
  for (const types of functionOverloads('Distance')) {
    const fields = types.map((type, index) => object(type === 'Region' || type === 'Polygon' ? 'Region | Polygon' : type,
      type === 'Point' || type === 'Line' ? `${index ? 'Second' : 'First'} ${type.toLowerCase()}` : type === 'Curve' ? 'Curve' : 'Polygon'))
    measurement(`Distance: ${types.join(', ')}`, fields, values => `Distance(${reference(values, 1)}, ${reference(values, 2)})`)
  }
  for (const types of functionOverloads('Angle')) {
    const labels = types.length === 3 ? ['First arm point', 'Vertex', 'Second arm point'] : ['First line', 'Second line']
    measurement(`Angle: ${types.join(', ')}`, types.map((type, index) => object(type, labels[index])),
      values => `Angle(${types.map((_, index) => reference(values, index + 1)).join(', ')})`)
  }
  measurement('Compare expressions', [expression('Left expression')], values => `(${reference(values, 1)})`)

  const predicates: Record<string, { label: string; labels: string[] }> = {
    IsSeparated: { label: 'Separated by curve', labels: ['First point', 'Second point', 'Separating curve'] },
    IsCoincident: { label: 'Coincident points', labels: ['First point', 'Second point'] },
    IsOn: { label: 'On curve or polygon', labels: ['Point to test', 'Curve or polygon'] },
    IsContained: { label: 'Inside curve or polygon', labels: ['Point to test', 'Curve or polygon'] },
    IsCollinear: { label: 'Collinear points', labels: ['First point', 'Second point', 'Third point'] },
    IsCyclic: { label: 'Concyclic points', labels: ['First point', 'Second point', 'Third point', 'Fourth point'] },
    IsDistinct: { label: 'Distinct points', labels: ['First point', 'Second point', 'Additional points'] },
    IsIntersecting: { label: 'Intersecting segments', labels: ['First segment', 'Second segment'] },
    IsConcurrent: { label: 'Concurrent lines', labels: ['First line', 'Second line', 'Third line'] },
    IsParallel: { label: 'Parallel lines', labels: ['First line', 'Second line'] },
    IsPerpendicular: { label: 'Perpendicular lines', labels: ['First line', 'Second line'] },
    IsTangent: { label: 'Tangent curves', labels: ['First curve', 'Second curve'] },
    IsConvex: { label: 'Convex polygon', labels: ['Polygon'] },
  }
  for (const [predicate, metadata] of Object.entries(predicates)) {
    for (const overload of functionOverloads(predicate)) {
      // Optional sensitivity is available through custom conditions; keep point picking unambiguous.
      if (overload.includes('Number') || overload.includes('List<Point>')) continue
      const fields = overload.map((type, i): CommandField => ({
        kind: 'object', type: type.endsWith('…') ? 'Point' : type === 'Region' || type === 'Polygon' ? 'Region | Polygon' : type,
        label: predicate === 'IsConvex' && overload[0] === 'Point' ? type.endsWith('…') ? 'Next vertex' : `Vertex ${i + 1}` : metadata.labels[i] ?? 'Next point',
        ...(type.endsWith('…') ? { multiple: true, minimum: 0 } : {}),
      }))
      const args = (values: readonly (readonly string[])[]) => values.slice(1).flat().join(', ')
      plans.push(plan(`${metadata.label}: ${overload.join(', ')}`, fields, {
        group: 'Geometry', kind: 'predicate',
        condition: values => `${predicate}(${args(values)})`,
        describe: values => `${metadata.label.toLowerCase()} (${values.slice(1).flat().join(', ') || '…'})`,
      }))
    }
  }
  plans.push(plan('Custom condition', [expression('Condition')], {
    group: 'Advanced', kind: 'custom', condition: values => reference(values, 1),
    describe: values => reference(values, 1),
  }))
  return plans
}

export function restrictionArguments(state: CommandInputState, values = state.values): string[] {
  const definition = state.plans[state.plan].restriction!, input = state.restriction!
  const condition = definition.condition(values, input.comparison)
  return [values[0][0], input.negated ? `!(${condition})` : condition]
}

export function restrictionSummary(state: CommandInputState): string {
  const definition = state.plans[state.plan].restriction!, input = state.restriction!
  if (definition.group === 'Advanced') return `${reference(state.values, 0)}: ${state.plans[state.plan].label}`
  const text = definition.describe(state.values, input.comparison)
  return `Adjust ${reference(state.values, 0)}: ${input.negated ? 'Not: ' : ''}${text}`
}
