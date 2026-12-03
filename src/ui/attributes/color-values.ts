/* Converts the color editor's HSB values to and from saved RGB colors. */
export interface Hsb { hue: number; saturation: number; brightness: number }

export function colorToHsb(color: string): Hsb {
  const [r, g, b] = [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16) / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const delta = max - min
  let hue = 0
  if (delta) {
    hue = 60 * (max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4)
  }
  return { hue: (hue + 360) % 360, saturation: max ? delta / max * 100 : 0, brightness: max * 100 }
}

export function hsbToColor({ hue, saturation, brightness }: Hsb): string {
  const s = saturation / 100, v = brightness / 100
  const channel = (offset: number) => {
    const k = (offset + hue / 60) % 6
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0')
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}
