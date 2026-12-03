/* Owns native inverse inputs and synchronizes the linked source document. */
import { createDocument, type DocumentSnapshot } from './model'
import type { ProgramResult, Value } from '../language/types'
import type { PointInput } from '../geometry/types'
import { invertPoint } from '../geometry/inversion'

export interface InversionProgram {
  document: DocumentSnapshot
  outputs: ReadonlyMap<number, number>
  inputs: ReadonlyMap<number, number>
  constrainedInputs: ReadonlySet<number>
}

export function createLinkedInversion(original: ReturnType<typeof createDocument>, program: InversionProgram,
  centerName: string, radius: number) {
  const document = createDocument()
  document.restore(program.document)
  let owner = original.result, previous = original.snapshot()
  const markerRow = [...program.outputs].find(([row]) => document.result.graphs.some(graph => graph.row === row && graph.name === centerName))![0]

  function synchronize(constrainedOnly = false) {
    const center = document.getPoint(centerName)
    if (!center) return
    const inversion = { center, power: radius * radius }, inputs = new Map<number, PointInput>()
    for (const [sourceRow, row] of program.inputs) {
      if (constrainedOnly && !program.constrainedInputs.has(sourceRow)) continue
      const value = document.result.lineValues.get(row)
      if (value?.kind !== 'point') continue
      const point = row === markerRow ? value.point : invertPoint(value.point, inversion)
      if (point) inputs.set(sourceRow, { ...point, retainPrecision: true })
    }
    if (inputs.size) original.applyConfiguration(inputs, original.result.intersectionHistory)
    owner = original.result; previous = original.snapshot()
  }

  function refresh() {
    if (owner === original.result) return
    const center = original.getPoint(centerName)
    if (!center) return
    const current = original.snapshot(), inversion = { center, power: radius * radius }
    const inputs = new Map<number, PointInput>([[markerRow, { ...center }]])
    for (const [sourceRow, row] of program.inputs) {
      const value = original.result.lineValues.get(sourceRow)
      if (value?.kind !== 'point' || row === markerRow) continue
      if (program.constrainedInputs.has(sourceRow) && JSON.stringify(previous.byLine.get(sourceRow)?.parameters) ===
        JSON.stringify(current.byLine.get(sourceRow)?.parameters)) continue
      const point = invertPoint(value.point, inversion)
      if (point) inputs.set(row, { ...point, retainPrecision: true })
    }
    for (const slider of original.result.sliders) {
      const row = [...program.outputs].find(([, sourceRow]) => sourceRow === slider.row)?.[0]
      if (row !== undefined && document.result.sliderInputs.get(row) !== slider.value) document.beginSliderMove(row)?.move(slider.value)
    }
    document.applyConfiguration(inputs, document.result.intersectionHistory)
    // Curve changes keep the inverse point's own parameter. Update the other pane
    // from that result rather than reusing its previous curve parameter.
    synchronize(true)
  }

  function result(): ProgramResult {
    const result = document.result
    const lineValues = new Map<number, Value>()
    for (const [row, sourceRow] of program.outputs) {
      const value = result.lineValues.get(row)
      if (value) lineValues.set(sourceRow, value)
    }
    return { ...result, lineValues,
      graphs: result.graphs.flatMap(graph => program.outputs.has(graph.row) ? [{ ...graph, row: program.outputs.get(graph.row)! }] : []),
      measurements: result.measurements.flatMap(value => program.outputs.has(value.row) ? [{ ...value, row: program.outputs.get(value.row)! }] : []),
      sliders: [],
    }
  }

  function translationTargets() {
    const targets = new Map<number, readonly number[]>()
    for (const [row, sourceRow] of program.outputs) {
      const own = document.translationTargets.get(row)
      if (own) targets.set(sourceRow, own)
    }
    // Retained curve definitions may still use helpers. Their handles are the
    // native free inputs, never the original document's coordinates.
    for (const [sourceRow, origins] of original.translationTargets) {
      const rows = origins.flatMap(origin => {
        const row = program.inputs.get(origin)
        return row !== undefined && document.translationTargets.has(row) ? [row] : []
      })
      if (rows.length) targets.set(sourceRow, rows)
    }
    return targets
  }

  return { document, outputs: program.outputs, inputs: program.inputs, refresh, result, synchronize,
    translationTargets,
    pointRow(sourceRow: number) { return [...program.outputs].find(([row, source]) => source === sourceRow && document.result.lineValues.get(row)?.kind === 'point')?.[0] },
    restore(snapshot: DocumentSnapshot) { document.restore(snapshot); owner = original.result; previous = original.snapshot() },
  }
}
