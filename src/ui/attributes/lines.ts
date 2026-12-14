/* Edits infinite-line display and arrow visibility for the selected lines. */
import { setOutermostPoints } from '../../presentation/line-extent'
import type { AttributeEntry, AttributePatch } from './types'

export function createLineControls(root: HTMLElement, onChange: (patch: AttributePatch, entries: AttributeEntry[]) => void) {
  const extent = root.querySelector<HTMLInputElement>('.attributes-extent-outermost')!
  const extentRow = root.querySelector<HTMLElement>('.attributes-extent')!
  const arrows = root.querySelector<HTMLInputElement>('.attributes-extent-arrows')!
  const arrowsRow = root.querySelector<HTMLElement>('.attributes-extent-arrows-row')!
  const status = root.querySelector<HTMLElement>('.attributes-extent-status')!
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  let entries: AttributeEntry[] = []
  let outermost: AttributeEntry[] = []

  function sync(value: AttributeEntry[], disabled: boolean) {
    entries = value
    outermost = entries.filter(entry => entry.attributes.lineExtent?.mode === 'outermost')
    root.hidden = extentRow.hidden = entries.length === 0
    extent.checked = outermost.length > 0 && outermost.length === entries.length
    extent.indeterminate = outermost.length > 0 && !extent.checked
    extent.disabled = disabled || root.hidden
    arrowsRow.hidden = outermost.length === 0
    arrows.checked = outermost.length > 0 && outermost.every(entry => entry.attributes.lineExtent?.arrows !== false)
    arrows.indeterminate = !arrows.checked && outermost.some(entry => entry.attributes.lineExtent?.arrows !== false)
    arrows.disabled = disabled || arrowsRow.hidden
    status.hidden = !outermost.some(entry => entry.object.linePoints!.length < 2)
    status.textContent = entries.length === 1 ? 'Two points on this line required.' : 'Some checked lines need two points.'
  }

  extent.addEventListener('change', () => {
    if (extent.disabled || !entries.length) return
    onChange(entry => ({ lineExtent: setOutermostPoints(entry.attributes.lineExtent, extent.checked) }), entries)
  }, options)

  arrows.addEventListener('change', () => {
    if (arrows.disabled || !outermost.length) return
    onChange(entry => ({ lineExtent: { ...entry.attributes.lineExtent!, arrows: arrows.checked } }), outermost)
  }, options)

  return { sync, close() { sync([], true) }, dispose() { lifetime.abort() } }
}
