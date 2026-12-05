/* Curve references and placement intent shared by the document and viewport. */
import type { Curve, Equation, Geometry, Point } from '../geometry/types'
import type { ProgramResult } from '../language/types'
import { uncommented } from '../language/comments'

export interface PlacementCurve extends Curve {
  row: number; reference: string
  displayEquation?: Equation // Optional presentation bounds used only for snapping visibility.
  intersections?(other: Curve): readonly Point[] | null
}
export type PointConstraint =
  | { kind: 'curve'; curve: PlacementCurve }
  | { kind: 'intersection'; first: PlacementCurve; second: PlacementCurve; index: number }
export interface PointPlacement { point: Point; constraint?: PointConstraint; existing?: { row: number }; object?: { row: number; equation: Geometry; name?: string } }

// Use evaluated construction frames; never reconstruct them from drawn equations.
export function placementCurves(source: readonly string[], result: ProgramResult): PlacementCurve[] {
  return result.graphs.flatMap(graph => {
    if (graph.equation.kind !== 'line' && graph.equation.kind !== 'conic') return []
    // Nested references must include brackets supplied by the editor preview.
    const expression = uncommented(source[graph.row - 1]).trim() + (result.completions.get(graph.row) ?? '')
    const value = graph.name ? result.variables.get(graph.name) : result.lineValues.get(graph.row)
    if (value?.kind === 'curve') return [{ ...value, row: graph.row,
      intersections: (other: Curve) => result.intersections(value, other)?.items.map(item => item.point) ?? null,
      reference: graph.name ?? expression }]
    if (value?.kind === 'polygon') {
      const index = value.edges.findIndex(edge => edge.equation === graph.equation)
      if (index < 0) return []
      const name = result.graphs.find(other => other.row === graph.row && other.equation.kind === 'region')?.name
      return [{ ...value.edges[index], row: graph.row, reference: `${name ?? expression}[${index}]`,
        intersections: (other: Curve) => result.intersections(value.edges[index], other)?.items.map(item => item.point) ?? null }]
    }
    return []
  })
}
