/* Encodes canvas selections as portable workspace fragments alongside plain source. */
import { copyDocument, type DocumentFragment } from './document/clipboard'
import type { ProgramResult } from './language/types'
import { decodeWorkspace, encodeWorkspace, type WorkspaceSnapshot, type WorkspaceState } from './workspace-storage'
import type { AttributeSnapshot } from './presentation/attribute-store'
import { parseProgram } from './language/program'

export interface ClipboardContent { text: string; data: string }
export interface ClipboardFragment extends DocumentFragment { workspace: WorkspaceState }

export function captureClipboard(state: WorkspaceSnapshot, result: ProgramResult, selected: ReadonlySet<number>): ClipboardContent | undefined {
  const { mapping, fragment } = copyDocument(state.document, result, selected)
  if (!fragment.document.source.trim()) return
  const attributes: AttributeSnapshot = {
    named: new Map(),
    byLine: new Map([...state.attributes.byLine].flatMap(([row, value]) => mapping.has(row) ?
      [[mapping.get(row)!, value] as const] : [])),
  }
  const workspace = encodeWorkspace({ ...state, document: fragment.document, attributes, sliderPositions: new Map() }, 1)
  return { text: fragment.document.source,
    data: JSON.stringify({ format: 'geometryapp.selection', version: 1, workspace, rows: fragment.rows, pointNames: fragment.pointNames }) }
}

export function readClipboard(data: string, text: string): ClipboardFragment | undefined {
  if (data) {
    try {
      const value = JSON.parse(data)
      if (value.format !== 'geometryapp.selection' || value.version !== 1 || typeof value.workspace !== 'string') return
      const workspace = decodeWorkspace(value.workspace)
      const count = workspace.document.source.split('\n').length
      if (!Array.isArray(value.rows) || !value.rows.every((row: unknown) => Number.isInteger(row) && Number(row) > 0 && Number(row) <= count) ||
        !Array.isArray(value.pointNames) || !value.pointNames.every((name: unknown) => typeof name === 'string')) return
      return { workspace, document: workspace.document, rows: value.rows, pointNames: value.pointNames }
    } catch { return }
  }
  if (!text.trim()) return
  const document = { source: text.replace(/\r\n?/g, '\n').trimEnd(), named: new Map(), byLine: new Map(),
    namedSliders: new Map(), lineSliders: new Map(), intersections: { pairs: new Map() } }
  const lines = parseProgram(document.source, true)
  const pointNames = lines.flatMap(line => line.name && (line.statement?.expression.kind === 'point' ||
    line.statement?.expression.kind === 'call' && line.statement.expression.name === 'Point') ? [line.name] : [])
  const workspace: WorkspaceState = { document, attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: true, sliderPositions: new Map() }
  return { document, workspace, rows: lines.map(line => line.row), pointNames }
}
