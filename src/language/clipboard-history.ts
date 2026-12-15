/* Remaps construction identities in copied intersection and tangent branch history. */
import type { IntersectionHistory } from '../geometry/intersection-tracking'
import { intersectionSelectionTag } from './intersection-selection'

export function remapConstructionHistory(history: IntersectionHistory, names: ReadonlyMap<string, string>, rows: ReadonlyMap<number, number>, promotedRows?: ReadonlyMap<number, string>): IntersectionHistory {
  function identity(value: string): string | undefined {
    if (value.startsWith('name:')) {
      const slash = value.indexOf('/')
      const root = value.slice(5, slash < 0 ? undefined : slash).split(',')
      if (root.some(name => !names.has(name))) return
      return `name:${root.map(name => names.get(name)).join(',')}${slash < 0 ? '' : value.slice(slash)}`
    }
    const row = value.match(/^(row|restriction):(\d+)(.*)$/)
    if (row?.[1]==='row' && promotedRows?.has(Number(row[2]))) return `name:${promotedRows.get(Number(row[2]))}${row[3]}`
    if (row) return rows.has(Number(row[2])) ? `${row[1]}:${rows.get(Number(row[2]))}${row[3]}` : undefined
    if (value.startsWith('[')) {
      const end = value.lastIndexOf(']') + 1
      const mapped = key(value.slice(0, end))
      return mapped ? mapped.text + value.slice(end) : undefined
    }
    return undefined
  }
  function key(value: string): { text: string; reversed: boolean } | undefined {
    try {
      const items: unknown = JSON.parse(value)
      if (!Array.isArray(items) || !items.every(item => typeof item === 'string')) return
      const tag = ['tangent','common-tangent','root','cp-tangent','cp-apollonius',intersectionSelectionTag].includes(items[0]) ? items[0] : undefined
      const references = (tag ? items.slice(1) : items).map(identity)
      if (references.length !== (tag === 'cp-apollonius' || tag === intersectionSelectionTag ? 3 : 2) || references.some(value => !value)) return
      const reversed = tag !== 'tangent' && tag !== 'cp-tangent' && tag !== 'cp-apollonius' && references[0]! > references[1]!
      if (reversed) {
        const first = references[0]
        references[0] = references[1]
        references[1] = first
      }
      return { text: JSON.stringify(tag ? [tag, ...references] : references), reversed }
    } catch { return }
  }
  return { pairs: new Map([...history.pairs].flatMap(([id, track]) => {
    const mapped = key(id)
    if (!mapped) return []
    return [[mapped.text, mapped.reversed ? {
      ...track, frame: { ...track.frame, axis: { x: -track.frame.axis.x, y: -track.frame.axis.y } },
      branches: track.branches.map(branch => ({ ...branch, local: { x: -branch.local.x, y: -branch.local.y } })),
    } : track]]
  })) }
}
