/* Keeps a bounded, explicitly saved color toolkit shared by appearance controls. */
export const validColor = (color: unknown): color is string => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)

export function createRecentColors(initial: readonly string[] = [], onChange = () => {}) {
  let values = [...new Set(initial.filter(validColor).map(color => color.toLowerCase()))].slice(0, 12)
  const listeners = new Set<() => void>()
  return {
    get values(): readonly string[] { return values },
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
