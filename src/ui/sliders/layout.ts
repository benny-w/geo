/* Places fixed-size controls in canvas CSS pixels, starting down the left edge. */
export interface Position { x: number; y: number }
export interface Size { width: number; height: number }
export const sliderSize = { width: 204, height: 60, margin: 16, gap: 12, track: 180, inset: 12, thumbY: 41 } as const

export function clampPosition(position: Position, size: Size): Position {
  return {
    x: Math.max(0, Math.min(position.x, size.width - sliderSize.width)),
    y: Math.max(0, Math.min(position.y, size.height - sliderSize.height)),
  }
}

export function placeSlider(size: Size, occupied: readonly Position[]): Position {
  const { width, height, margin, gap } = sliderSize
  const x = Math.max(0, Math.min(margin, size.width - width))
  let y = margin
  while (y + height <= size.height - margin) {
    const overlap = occupied.find(other =>
      x < other.x + width + gap && x + width + gap > other.x &&
      y < other.y + height + gap && y + height + gap > other.y)
    if (!overlap) return { x, y }
    y = overlap.y + height + gap
  }
  return clampPosition({ x, y: size.height - height - margin }, size)
}
