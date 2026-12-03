/* Toggles whole selected rows while preserving caret offsets and indentation. */
export function toggleComments(source: string, start: number, end: number) {
  const first = source.slice(0, start).lastIndexOf('\n') + 1
  const last = source.indexOf('\n', end > start && source[end - 1] === '\n' ? end - 1 : end)
  const limit = last < 0 ? source.length : last
  const rows = source.slice(first, limit).split('\n')
  const uncomment = rows.filter(row => row.trim()).every(row => /^\s*\/\//.test(row)) && rows.some(row => row.trim())
  const edits: { offset: number; removed: number; inserted: string }[] = []
  let offset = first
  for (const row of rows) {
    const indent = row.match(/^\s*/)![0].length
    if (row.trim() || rows.length === 1) edits.push({ offset: offset + indent,
      removed: uncomment ? row.slice(indent).startsWith('// ') ? 3 : 2 : 0, inserted: uncomment ? '' : '// ' })
    offset += row.length + 1
  }
  const translate = (position: number) => position + edits.reduce((delta, edit) =>
    delta + (position < edit.offset ? 0 : edit.inserted.length - Math.min(edit.removed, position - edit.offset)), 0)
  let text = source
  for (const edit of [...edits].reverse()) text = text.slice(0, edit.offset) + edit.inserted + text.slice(edit.offset + edit.removed)
  return { source: text, start: translate(start), end: translate(end) }
}
