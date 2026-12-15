/* Groups equivalent Intersect filters and names the saved order for each call. */
import type { Expression } from './parser'
import { rewriteExpressionReferences } from './rename'
import { expressionSource } from './source'
import type { IntersectionHistory } from '../geometry/intersection-tracking'

export const intersectionSelectionTag = 'intersect-selection'

// Called in evaluation order. Choice 0 keeps the track's current selection.
export type IntersectionChoice = (count: number, selector: string) => number

const filterKeys = new WeakMap<Expression, { name?: string; key: string }>()

export function intersectionFilterKey(filter: Expression | undefined, name?: string): string {
  if (!filter) return ''
  const saved = filterKeys.get(filter)
  if (saved && saved.name === name) return saved.key
  const source = expressionSource(filter)
  const key = name ? rewriteExpressionReferences(source, new Map([[name, 'self']]), new Set()) : source
  filterKeys.set(filter, { name, key })
  return key
}

interface IntersectionStart {
  coordinates: readonly number[]
  restart: number
  history: IntersectionHistory
  choices: readonly number[]
}

export function intersectionAlternatives(limit: number) {
  const pending: IntersectionStart[] = []
  const starts = new Map<number, IntersectionStart>()
  const observed = new Map<number, Set<string>>()
  return {
    take(restart: number) {
      const start = pending.shift()
      if (!start) return
      starts.set(restart, start)
      return start.coordinates
    },
    forRestart(restart: number) { return starts.get(restart) },
    choices(coordinates: readonly number[], restart: number, history: IntersectionHistory, starting: boolean) {
      const alternate = starts.get(restart)
      const start = (starting ? alternate : undefined) ?? {
        coordinates, restart: alternate?.restart ?? restart, history, choices: [],
      }
      const decisions: { count: number; selector: string }[] = []
      const choose: IntersectionChoice = (count, selector) => {
        decisions.push({ count, selector })
        return start.choices[decisions.length - 1] ?? 0
      }
      return {
        choose,
        finish() {
          if (!decisions.length || pending.length >= limit) return
          const signature = JSON.stringify(decisions)
          const patterns = observed.get(start.restart) ?? new Set<string>()
          // Finite differences can reveal new branches near a tangency or
          // filter boundary. Reuse the first probe for each choice pattern.
          if (!starting && patterns.has(signature)) return
          patterns.add(signature)
          observed.set(start.restart, patterns)
          const prefix = [...start.choices]
          // The numerical search reuses its finite-difference coordinate array.
          const seed = { ...start, coordinates: [...start.coordinates] }
          for (const { count } of decisions.slice(prefix.length)) {
            // Replay the preceding decisions so dependent selectors can
            // discover their own choices on the new branch.
            for (let choice = 1; choice < count && pending.length < limit; choice++)
              pending.push({ ...seed, choices: [...prefix, choice] })
            prefix.push(0)
          }
        },
      }
    },
  }
}
