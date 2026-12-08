/* Share repeated pens without obscuring one-off styles or changing drawing order. */
export function createPens(unique: (name: string) => string) {
  const entries: { expression: string; role: string; count: number; name?: string }[] = []
  const indices = new Map<string, number>()
  return {
    at(expression: string, role: string): string {
      let index = indices.get(expression)
      if (index === undefined) {
        index = entries.length; indices.set(expression, index)
        entries.push({ expression, role, count: 0 })
      }
      entries[index].count++
      return `\u0001${index}\u0002`
    },
    definitions(): string[] {
      return entries.filter(entry => entry.count > 1).map(entry => {
        entry.name = unique(entry.role)
        return `pen ${entry.name} = ${entry.expression};`
      })
    },
    resolve(source: string): string {
      return source.replace(/\u0001(\d+)\u0002/g, (_, index) => entries[Number(index)].name ?? entries[Number(index)].expression)
    },
  }
}
