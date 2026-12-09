/* Shares line display modes while keeping each line's endpoint choices independent. */
import type { AttributeEntry, AttributePatch } from './types'

export function createLineControls(root: HTMLElement, onChange: (patch: AttributePatch, entries: AttributeEntry[]) => void) {
  const doc = root.ownerDocument
  const extent = root.querySelector<HTMLSelectElement>('.attributes-extent-mode')!
  const arrows = root.querySelector<HTMLInputElement>('.attributes-extent-arrows')!
  const arrowsRow = root.querySelector<HTMLElement>('.attributes-extent-arrows-row')!
  const endpointRoot = root.querySelector<HTMLElement>('.attributes-line-endpoints')!
  const groups = root.querySelector<HTMLElement>('.attributes-line-endpoint-groups')!
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  let endpoints: AbortController | undefined
  let entries: AttributeEntry[] = []
  let hidden = false
  let editors: { sync: () => void }[] = []

  function endpointEditor(element: HTMLElement, entry: AttributeEntry, section?: HTMLElement) {
    const inputs = element.querySelector<HTMLElement>('.attributes-endpoints')!
    const from = element.querySelector<HTMLSelectElement>('.attributes-extent-from')!
    const to = element.querySelector<HTMLSelectElement>('.attributes-extent-to')!
    const status = element.querySelector<HTMLElement>('.attributes-extent-status')!
    const points = entry.object.linePoints!

    function endpointOptions(select: HTMLSelectElement, selected?: string, other?: string) {
      select.textContent = ''
      const option = (value: string, label: string, disabled = false) => {
        const element = doc.createElement('option')
        element.value = value
        element.textContent = label
        element.disabled = disabled
        select.append(element)
      }
      if (!selected || !points.some(point => point.reference === selected)) {
        option(selected ?? '', selected ? 'Unavailable point' : 'Choose point', true)
      }
      for (const point of points) option(point.reference, point.label, point.reference === other)
      select.value = selected ?? ''
      select.disabled = hidden || points.length < 2
    }

    for (const [select, key, other] of [[from, 'from', 'to'], [to, 'to', 'from']] as const) {
      select.addEventListener('change', () => {
        const saved = entry.attributes.lineExtent
        if (!saved || select.disabled || select.value === saved[other] ||
          !points.some(point => point.reference === select.value)) return
        onChange({ lineExtent: { ...saved, [key]: select.value } }, [entry])
      }, { signal: endpoints!.signal })
    }

    return { sync() {
      const value = entry.attributes.lineExtent
      const mode = value?.mode ?? 'screen'
      inputs.hidden = mode !== 'points'
      endpointOptions(from, value?.from, value?.to)
      endpointOptions(to, value?.to, value?.from)
      const missing = points.length < 2 || mode === 'points' &&
        (!points.some(point => point.reference === value?.from) || !points.some(point => point.reference === value?.to))
      status.hidden = mode === 'screen' || !missing
      status.textContent = points.length < 2 ? 'Two points on this line required.' : 'Choose two endpoints.'
      if (section) section.hidden = inputs.hidden && status.hidden
    } }
  }

  function reset() {
    endpoints?.abort()
    endpoints = undefined
    editors = []
    groups.replaceChildren()
  }

  function sync(value: AttributeEntry[], disabled: boolean) {
    if (entries !== value) {
      reset()
      entries = value
      endpoints = new AbortController()
      endpointRoot.hidden = entries.length !== 1
      for (const entry of entries) {
        if (entries.length === 1) editors.push(endpointEditor(endpointRoot, entry))
        else {
          const section = doc.createElement('fieldset')
          section.className = 'attributes-group'
          const legend = doc.createElement('legend')
          legend.textContent = entry.object.name ?? `Line (row ${entry.object.row})`
          const content = endpointRoot.cloneNode(true) as HTMLElement
          content.hidden = false
          section.append(legend, content)
          groups.append(section)
          editors.push(endpointEditor(content, entry, section))
        }
      }
    }
    hidden = disabled
    root.hidden = entries.length === 0
    root.querySelector<HTMLElement>('.attributes-extent')!.hidden = root.hidden
    const attributes = entries[0]?.attributes
    extent.value = attributes?.lineExtent?.mode ?? 'screen'
    extent.disabled = hidden || root.hidden
    arrowsRow.hidden = !entries.some(entry => entry.attributes.lineExtent?.mode === 'outermost')
    const outermost = entries.filter(entry => entry.attributes.lineExtent?.mode === 'outermost')
    arrows.checked = outermost[0]?.attributes.lineExtent?.arrows !== false
    arrows.indeterminate = outermost.some(entry => (entry.attributes.lineExtent?.arrows !== false) !== arrows.checked)
    arrows.disabled = hidden || root.hidden || arrowsRow.hidden
    for (const editor of editors) editor.sync()
  }

  extent.addEventListener('change', () => {
    const mode = extent.value
    if (extent.disabled || mode !== 'screen' && mode !== 'points' && mode !== 'outermost') return
    onChange(entry => {
      const saved = entry.attributes.lineExtent
      const points = entry.object.linePoints!
      const from = saved?.from ?? points[0]?.reference
      const to = saved?.to ?? points.find(point => point.reference !== from)?.reference
      return { lineExtent: { ...saved, mode, from, to } }
    }, entries)
  }, options)

  arrows.addEventListener('change', () => {
    if (arrows.disabled) return
    onChange(entry => ({ lineExtent: { ...entry.attributes.lineExtent!, arrows: arrows.checked } }),
      entries.filter(entry => entry.attributes.lineExtent?.mode === 'outermost'))
  }, options)

  return { sync, close() { reset(); entries = [] }, dispose() { reset(); lifetime.abort() } }
}
