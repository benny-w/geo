/* Keeps saved colors and the active style's defaults in a bounded shared toolkit. */
export const validColor = (color: unknown): color is string => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)

export function createRecentColors(initial: readonly string[] = [], onChange = () => {}, defaults: readonly string[] = []) {
  let values = [...new Set(initial.filter(validColor).map(color => color.toLowerCase()))].slice(0, 12)
  const listeners = new Set<() => void>()
  function include(colors: readonly string[]) {
    const added = [...new Set(colors.filter(validColor).map(color => color.toLowerCase()))].filter(color => !values.includes(color)).slice(0, 12)
    if (!added.length) return false
    values = [...values.slice(0, 12 - added.length), ...added]
    return true
  }
  include(defaults)
  return {
    get values(): readonly string[] { return values },
    include(colors: readonly string[]) {
      if (!include(colors)) return
      for (const listener of listeners) listener()
      onChange()
    },
    remember(color: string) {
      if (!validColor(color)) return
      color = color.toLowerCase()
      values = [color, ...values.filter(value => value !== color)].slice(0, 12)
      for (const listener of listeners) listener()
      onChange()
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
}

export type RecentColors = ReturnType<typeof createRecentColors>
