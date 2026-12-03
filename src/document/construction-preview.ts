/* Evaluates temporary outputs against isolated construction identities and history. */
import type { Geometry } from '../geometry/types'
import { parseStatement } from '../language/parser'
import { evaluateInProgram } from '../language/program'
import type { ProgramResult, Value } from '../language/types'

export function constructionPreview(command: string, inputs: readonly string[], result: ProgramResult): Geometry[] {
  // Restrictions change existing definitions; a hover must never run a solver.
  if (command === 'Restrict' || command === 'IdentifyCenter') return []
  try {
    const expression = parseStatement(`${command}(${inputs.join(', ')})`).expression
    return previewGeometry(evaluateInProgram(expression, result, 'construction-preview'))
  } catch {
    // Undefined constructions disappear until the pointer returns to a valid position.
    return []
  }
}

function previewGeometry(value: Value): Geometry[] {
  switch (value.kind) {
    case 'point': return [{ kind: 'point', point: value.point }]
    case 'curve': return [value.equation]
    case 'angle': case 'region': return [value]
    case 'polygon': return [value.region]
    case 'list': return value.items.flatMap(previewGeometry)
    case 'trace': return previewGeometry(value.object)
    default: return []
  }
}
