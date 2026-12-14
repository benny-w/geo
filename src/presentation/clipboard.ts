/* Remaps polygon edge label placements when copied definitions receive new names. */
import type { ObjectAttributes } from './attributes'

export function remapAttributes<T extends Partial<ObjectAttributes>>(value: T, names: ReadonlyMap<string, string>): T {
  return { ...value,
    ...(value.labelPlacements ? { labelPlacements: Object.fromEntries(Object.entries(value.labelPlacements).map(([key, placement]) =>
      [key.startsWith('edge:') ? `edge:${names.get(key.slice(5)) ?? key.slice(5)}` : key, placement])) } : {}),
  }
}
