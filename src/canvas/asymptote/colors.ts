/* One named pen for every color used by drawing commands. */
import { number } from './names'

function family(red: number, green: number, blue: number): string {
  const high = Math.max(red, green, blue), low = Math.min(red, green, blue), spread = high - low
  if (high < 0.25) return 'black'
  if (spread < 0.08) return high > 0.97 ? 'white' : 'gray'
  const hue = ((high === red ? (green - blue) / spread : high === green ? (blue - red) / spread + 2 : (red - green) / spread + 4) * 60 + 360) % 360
  return hue < 20 || hue >= 345 ? 'red' : hue < 50 ? 'orange' : hue < 70 ? 'yellow' :
    hue < 165 ? 'green' : hue < 195 ? 'cyan' : hue < 260 ? 'blue' : hue < 310 ? 'purple' : 'pink'
}

export function createColors(unique: (name: string) => string) {
  const names = new Map<string, string>(), counts = new Map<string, number>()
  const definitions: string[] = []
  return { definitions, at(hex: string): string {
    hex = hex.toLowerCase()
    const existing = names.get(hex)
    if (existing) return existing
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    const base = family(rgb[0], rgb[1], rgb[2]), count = (counts.get(base) ?? 0) + 1
    counts.set(base, count)
    const name = unique(`${base}${count}`)
    definitions.push(`pen ${name} = rgb(${rgb.map(number).join(', ')});`)
    names.set(hex, name)
    return name
  } }
}
