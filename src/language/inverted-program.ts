/* Presents the inverse of an evaluated document without reevaluating its source. */
import type { Inversion } from '../geometry/types'
import { invertPoint } from '../geometry/inversion'
import { excludedInversionRows, inversionImage } from './inversion'
import type { ProgramResult, Value } from './types'

export function invertedProgram(result: ProgramResult, centerName: string, inversion: Inversion): ProgramResult {
  const excluded = excludedInversionRows(result)
  const variables = new Map<string, Value>(), lineValues = new Map<number, Value>()
  const graphs: ProgramResult['graphs'] = [], measurements: ProgramResult['measurements'] = []
  for (const [name, value] of result.variables) {
    try { variables.set(name, name === centerName ? value : inversionImage(value, inversion)) } catch { /* Poles have no finite image. */ }
  }
  for (const [row, value] of result.lineValues) {
    if (excluded.has(row)) continue
    try { lineValues.set(row, inversionImage(value, inversion)) } catch { /* Keep independent objects. */ }
  }
  for (const graph of result.graphs) {
    if (graph.name === centerName && graph.equation.kind === 'point') {
      graphs.push(graph); lineValues.set(graph.row, { kind: 'point', point: inversion.center }); continue
    }
    if (excluded.has(graph.row)) continue
    try {
      const g = graph.equation
      if (g.kind === 'point') {
        const point = invertPoint(g.point, inversion)
        if (point) graphs.push({ ...graph, equation: { kind: 'point', point } })
      } else if (g.kind === 'line' || g.kind === 'conic') {
        const curve = graph.name ? result.variables.get(graph.name) : result.lineValues.get(graph.row)
        const value = curve?.kind === 'curve' ? inversionImage(curve, inversion) : undefined
        if (value?.kind === 'curve') graphs.push({ ...graph, equation: value.equation })
        else {
          const polygon = result.lineValues.get(graph.row)
          if (polygon?.kind === 'polygon') {
            const edge = polygon.edges.find(edge => edge.equation === g)
            const image = edge && inversionImage(edge, inversion)
            if (image?.kind === 'curve') graphs.push({ ...graph, equation: image.equation })
          }
        }
      } else {
        const image = inversionImage(g, inversion)
        if (image.kind === 'region' || image.kind === 'angle') graphs.push({ ...graph, equation: image })
      }
    } catch { /* A temporarily singular object must not hide other rows. */ }
  }
  for (const measurement of result.measurements) {
    if (excluded.has(measurement.row)) continue
    const anchor = invertPoint(measurement.anchor, inversion)
    if (anchor) measurements.push({ ...measurement, anchor })
  }
  return { ...result, variables, lineValues, graphs, measurements, sliders: [] }
}
