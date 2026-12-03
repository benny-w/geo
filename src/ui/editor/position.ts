/*
 * Computes editor cursor labels from text offsets.
 * cursorPosition() returns the one-based row and column at an offset.
 */
export function cursorPosition(source: string, offset: number): { row: number; column: number } {
  const before = source.slice(0, offset)
  const row = before.split('\n').length
  const column = before.length - before.lastIndexOf('\n')
  return { row, column }
}
