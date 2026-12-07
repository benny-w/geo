/* Match an ordered selection to complete tool inputs without changing the document. */
import type { Geometry } from './geometry/types'
import { acceptsCommandField, acceptsToolInput, commandPickValues, commandPlans, constructionTools, toolInputCount, type CommandPlan, type ToolMode } from './construction-tools'

function inputKind(geometry: Geometry): string {
  if (geometry.kind === 'line') return `line:${!!geometry.inequality}:${!!geometry.inequality && Number.isFinite(geometry.inequality.min) && Number.isFinite(geometry.inequality.max)}`
  if (geometry.kind === 'conic') return `conic:${geometry.conic.a !== 0 && geometry.conic.a === geometry.conic.c && geometry.conic.b === 0}:${!!geometry.arc}`
  return geometry.kind
}

function matchOrder(inputs: readonly Geometry[], accepts: (prefix: readonly Geometry[], next: Geometry) => boolean): number[] | undefined {
  function valid(order: number[]) { return order.every((index, i) => accepts(order.slice(0, i).map(index => inputs[index]), inputs[index])) }
  const original = inputs.map((_, index) => index)
  if (valid(original)) return original
  function search(order: number[]): number[] | undefined {
    if (order.length === inputs.length) return order
    // Equivalent input types need only one attempt; keep their selection order.
    const tried = new Set<string>()
    for (const [index, input] of inputs.entries()) {
      if (order.includes(index) || tried.has(inputKind(input))) continue
      tried.add(inputKind(input))
      if (!accepts(order.map(index => inputs[index]), input)) continue
      const match = search([...order, index])
      if (match) return match
    }
  }
  return search([])
}

export function selectedToolInputs(mode: ToolMode, inputs: readonly Geometry[]): number[] | undefined {
  if (!inputs.length || !constructionTools[mode].command || constructionTools[mode].numberInput) return
  if (mode === 'polygon') return inputs.length >= 3 && inputs.every(input => input.kind === 'point') ? inputs.map((_, i) => i) : undefined
  if (!inputs.some(input => toolInputCount(mode, input) === inputs.length)) return
  return matchOrder(inputs, (prefix, input) => acceptsToolInput(mode, prefix, input) &&
    toolInputCount(mode, prefix[0] ?? input) === inputs.length)
}

export function selectedCommandInputs(command: string, inputs: readonly Geometry[]): { plan: CommandPlan; order: number[] } | undefined {
  if (!inputs.length || command === 'Restrict') return
  const plans = commandPlans(command).filter(plan => plan.fields.length && plan.fields.every(field => field.kind === 'object'))
  function complete(plan: CommandPlan, order: number[]) {
    const values = commandPickValues(plan, order.map(index => ({ reference: String(index), geometry: inputs[index] })))
    return values && plan.fields.every((field, i) => field.multiple ? values[i].length >= (field.minimum ?? 0) : values[i].length === 1)
  }
  const original = inputs.map((_, i) => i)
  for (const plan of plans) if (complete(plan, original)) return { plan, order: original }
  for (const plan of plans) {
    const minimum = plan.fields.reduce((sum, field) => sum + (field.multiple ? field.minimum ?? 0 : 1), 0)
    if (inputs.length < minimum || !plan.fields.some(field => field.multiple) && inputs.length !== minimum) continue
    const order = matchOrder(inputs, (prefix, input) => {
      const index = plan.fields.findIndex((field, i) => field.multiple || i >= prefix.length)
      return index >= 0 && acceptsCommandField(plan.fields[index], input)
    })
    if (order && complete(plan, order)) return { plan, order }
  }
}
