/* Remaps appearance references when copied definitions receive new names and rows. */
import type { ObjectAttributes } from './attributes'

export function remapAttributes<T extends Partial<ObjectAttributes>>(value: T, names: ReadonlyMap<string, string>, rows: ReadonlyMap<number, number>): T {
  function reference(value: string | undefined) {
    if (value?.startsWith('name:')) return `name:${names.get(value.slice(5)) ?? value.slice(5)}`
    if (value?.startsWith('row:')) return `row:${rows.get(Number(value.slice(4))) ?? 0}`
    return value
  }
  return { ...value,
    ...(value.lineExtent ? { lineExtent: { ...value.lineExtent,
      from: reference(value.lineExtent.from), to: reference(value.lineExtent.to) } } : {}),
    ...(value.labelPlacements ? { labelPlacements: Object.fromEntries(Object.entries(value.labelPlacements).map(([key, placement]) =>
      [key.startsWith('edge:') ? `edge:${names.get(key.slice(5)) ?? key.slice(5)}` : key, placement])) } : {}),
  }
}
