/*
 * Preserves per-line constructor inputs and appearance across source edits.
 * changedRange() infers the smallest replacement span; reconcileLineInputs() follows
 * surviving text to new rows and drops history for emptied or fully replaced lines.
 * removeEditedRows() removes provisional rows that survive a simultaneous text edit.
 */
export interface SourceEdit { start: number; end: number }

// Remove abandoned provisional rows while preserving edits to surviving text.
export function removeEditedRows(previous: string, next: string, removed: readonly number[], edit?: SourceEdit): string {
  const rows = reconcileLineInputs(previous.split('\n'), next.split('\n'), new Map(removed.map(row => [row, true])), edit)
  return next.split('\n').filter((_text, index) => !rows.has(index + 1)).join('\n')
}

// Without an editor replacement range, treat the smallest changed span as the edit.
export function changedRange(previous: string, next: string): SourceEdit {
  let start = 0
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++
  let end = previous.length
  let nextEnd = next.length
  while (end > start && nextEnd > start && previous[end - 1] === next[nextEnd - 1]) {
    end--
    nextEnd--
  }
  return { start, end }
}

// Line history follows surviving text, even through temporary syntax/value changes.
// Explicit replacement ranges distinguish replacing a whole line from renaming it.
export function reconcileLineInputs<T>(previous: string[], next: string[], points: ReadonlyMap<number, T>, edit?: SourceEdit): Map<number, T> {
  // A multi-row comment toggle retains every row's text and constructor history.
  const withoutMarker = (text: string) => text.replace(/^(\s*)\/\/ ?/, '$1')
  if (!edit && previous.length === next.length && previous.every((text, index) =>
    text === next[index] || withoutMarker(text) === next[index] || text === withoutMarker(next[index]))) {
    return new Map([...points].filter(([row]) => next[row - 1]?.trim()))
  }
  const before = previous.join('\n')
  const after = next.join('\n')
  const { start, end } = edit ?? changedRange(before, after)
  const delta = after.length - before.length
  const result = new Map<number, T>()
  let offset = 0
  previous.forEach((text, index) => {
    const point = points.get(index + 1)
    const lineEnd = offset + text.length
    if (point !== undefined) {
      const prefixEnd = Math.max(offset, Math.min(lineEnd, start))
      const suffixStart = Math.min(lineEnd, Math.max(offset, end))
      const prefix = before.slice(offset, prefixEnd).trim()
      const suffix = before.slice(suffixStart, lineEnd).trim()
      // Prefer the suffix when a line splits: it usually contains the Point() call.
      const anchor = suffix ? suffixStart + delta : prefix ? offset : undefined
      if (anchor !== undefined) {
        const row = after.slice(0, anchor).split('\n').length
        if (next[row - 1]?.trim()) result.set(row, point)
      }
    }
    offset = lineEnd + 1
  })
  return result
}
