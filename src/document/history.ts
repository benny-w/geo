/* Stores snapshot order, undo/redo branches, and bounded snapshots for persistence. */
export interface HistoryState<T> { entries: T[]; index: number }

export function trimHistory<T>(state: HistoryState<T>, limit: number): HistoryState<T> {
  let start = Math.max(0, state.index - Math.floor(limit / 2))
  const end = Math.min(state.entries.length, start + limit)
  start = Math.max(0, end - limit)
  return { entries: state.entries.slice(start, end), index: state.index - start }
}

export function createHistory<T>(initial: T, saved?: HistoryState<T>) {
  let entries = saved ? [...saved.entries] : [initial]
  let index = saved?.index ?? 0
  let lastGroup: object | undefined
  entries[index] = initial

  return {
    replaceCurrent(snapshot: T) { entries[index] = snapshot },
    record(snapshot: T, group?: object) {
      entries = entries.slice(0, index + 1)
      if (group && group === lastGroup) entries[index] = snapshot
      else {
        entries.push(snapshot)
        index++
      }
      lastGroup = group
    },
    discardCurrent(): T | undefined {
      lastGroup = undefined
      if (index === 0) return undefined
      entries.splice(index, 1)
      return entries[--index]
    },
    step(direction: -1 | 1): T | undefined {
      lastGroup = undefined
      const next = index + direction
      if (next < 0 || next >= entries.length) return undefined
      index = next
      return entries[index]
    },
    snapshot(limit = entries.length, provisional = 0): HistoryState<T> {
      const state = { entries: provisional ? entries.slice(0, index + 1 - provisional) : [...entries], index: index - provisional }
      return trimHistory(state, limit)
    },
  }
}
