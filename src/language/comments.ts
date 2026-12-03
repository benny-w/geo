/* Locates line comments without interpreting markers inside quoted strings. */
export function commentStart(source: string): number {
  let quoted = false
  for (let index = 0; index < source.length; index++) {
    if (quoted && source[index] === '\\') { index++; continue }
    if (source[index] === '"') quoted = !quoted
    else if (!quoted && source.startsWith('//', index)) return index
  }
  return source.length
}

export function uncommented(source: string): string {
  return source.slice(0, commentStart(source))
}
