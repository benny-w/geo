/* Approximate Asymptote alignment from the preview's measured label box. */
import type { LabelLayout } from '../rendering/labels'
import { formatNumber } from '../../utils/format-number'

export function labelAlignment(layout: Pick<LabelLayout, 'anchor' | 'bounds'>, margin: number): string {
  const { bounds, anchor } = layout
  const dx = (bounds.left + bounds.right) / 2 - anchor.x
  const dy = anchor.y - (bounds.top + bounds.bottom) / 2
  if (Math.hypot(dx, dy) < 1e-8) return '(0,0)'
  const width = (bounds.right - bounds.left) / 2, height = (bounds.bottom - bounds.top) / 2
  // Asymptote aligns the text box first, then adds alignment*labelmargin(p).
  // Canvas font metrics approximate the TeX box; overlapping placements use a small gap.
  const extent = Math.max(0.01, (Math.abs(dx) - width) / margin, (Math.abs(dy) - height) / margin)
  const x = dx / (margin + width / extent), y = dy / (margin + height / extent)
  const length = formatNumber(Math.hypot(x, y), 3)
  const angle = formatNumber(Math.atan2(y, x) * 180 / Math.PI, 4)
  return `${length === '1' ? '' : `${length}*`}dir(${angle})`
}
