/*
 * Presents row numbers, value results, visibility controls, and selection.
 * Result overlays pass pointer events through to the textarea and use their
 * visible bounds to identify right clicks.
 */
import { defaultAttributes, type ObjectAttributes } from '../../presentation/attributes'
import { bindAttributePress } from '../attributes/press'
import { diagnosticLabel } from '../../errors'
import { formatValue } from '../../utils/format-value'
import { triangleCenterLabel } from '../../geometry/triangle-center-names'
import { bindErrorTooltip } from './tooltip'
import { annotationLeft, editorSpacing, scrollFromWheel } from './scrolling'
import type { LineError, ProgramResult, Value } from '../../language/types'
import { isComplexDomain } from '../../language/projective-values'
import { curveType } from '../../presentation/objects'
import { getSettings, subscribeSettings } from '../../settings/model'
import { usesCommandModifier } from '../shortcut-labels'
import { createResultMenu, type ResultDetails } from './result-menu'

export type RowSelectionMode = 'replace' | 'toggle' | 'range'

const resultTypes: Record<Exclude<Value['kind'], 'curve'>, string> = {
  angle: 'Angle', condition: 'Condition', list: 'List', number: 'Number', point: 'Point',
  polygon: 'Polygon area', region: 'Region', trace: 'Trace',
}

function resultType(value: Value) {
  if (value.kind === 'number' && value.measurement) return 'Distance'
  if (value.kind !== 'curve') return resultTypes[value.kind]
  if (value.projective) return `Projective ${value.projective.kind}`
  if (value.equation.kind === 'conic' && value.equation.arc) return 'Arc'
  return curveType(value.equation, value)
}

export function createAnnotations(panel: HTMLElement, onToggleVisibility: (row: number) => void, onAttributes?: (row: number, button: HTMLButtonElement) => void, onSelectRow?: (row: number, mode: RowSelectionMode) => void) {
  const visibility = panel.querySelector<HTMLElement>('.editor-visibility-lines')!
  const visibilityColumn = panel.querySelector<HTMLElement>('.editor-visibility')!
  const numbers = panel.querySelector<HTMLElement>('.editor-line-numbers')!
  const results = panel.querySelector<HTMLElement>('.editor-result-lines')!
  const highlights = panel.querySelector<HTMLElement>('.editor-highlight-lines')!
  const tooltip = panel.querySelector<HTMLElement>('[role="tooltip"]')!
  const gutter = panel.querySelector<HTMLElement>('.editor-gutter')!
  const resultColumn = panel.querySelector<HTMLElement>('.editor-results')!
  const highlightColumn = panel.querySelector<HTMLElement>('.editor-highlights')!
  const doc = panel.ownerDocument
  const input = panel.querySelector<HTMLTextAreaElement>('textarea')!
  const scroller = panel.querySelector<HTMLElement>('.editor-input-scroll')!
  const completions = panel.querySelector<HTMLElement>('.editor-completions')!
  const errorTooltip = bindErrorTooltip(numbers, tooltip)
  const resultMenu = createResultMenu(panel, input)
  const fullResults = new Map<number, ResultDetails>()
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  let events = new AbortController()
  let lineEnds: number[] = []

  function shadeResults(enabled: boolean) {
    resultColumn.classList.toggle('is-shaded', enabled)
  }
  shadeResults(getSettings().editor.shadeAnnotations)
  const unsubscribe = subscribeSettings(next => shadeResults(next.editor.shadeAnnotations))

  for (const column of [visibilityColumn, gutter]) column.addEventListener('wheel', event => {
    if (!event.ctrlKey && scrollFromWheel(scroller, event)) event.preventDefault()
  }, { ...options, passive: false })

  function resultAt(x: number, y: number) {
    const viewport = resultColumn.getBoundingClientRect()
    if (x < viewport.left || x >= viewport.right || y < viewport.top || y >= viewport.bottom) return
    const first = results.firstElementChild?.getBoundingClientRect()
    if (!first?.height) return
    const index = Math.floor((y - first.top) / first.height)
    const tag = results.children[index]?.firstElementChild?.getBoundingClientRect()
    if (tag && x >= tag.left && x < tag.right && y >= tag.top && y < tag.bottom) return index + 1
  }

  function openResult(row: number, x: number, y: number) {
    const result = fullResults.get(row)
    if (!result) return false
    resultMenu.open(result, x, y)
    return true
  }

  scroller.addEventListener('mousedown', event => {
    if ((event.button === 2 || event.button === 0 && event.ctrlKey && usesCommandModifier()) &&
      resultAt(event.clientX, event.clientY)) event.preventDefault()
  }, options)
  scroller.addEventListener('contextmenu', event => {
    const row = resultAt(event.clientX, event.clientY)
    if (!row || event.defaultPrevented || !openResult(row, event.clientX, event.clientY)) return
    event.preventDefault()
    event.stopPropagation()
  }, options)
  function openAtRow(row: number) {
    const tag = results.children[row - 1]?.firstElementChild?.getBoundingClientRect()
    if (!tag) return false
    const viewport = resultColumn.getBoundingClientRect()
    return openResult(row, Math.min(tag.left, viewport.right), tag.bottom)
  }

  function render(lineCount: number, program: ProgramResult, attributes: ReadonlyMap<number, ObjectAttributes>) {
    resultMenu.close(true)
    fullResults.clear()
    let offset = 0
    lineEnds = input.value.split('\n').map(text => {
      const end = offset + text.length
      offset = end + 1
      return end
    })
    events.abort()
    events = new AbortController()
    errorTooltip.hide()
    const errors = new Map(program.errors.map(error => [error.row, error]))
    const numberRows = doc.createDocumentFragment()
    const resultRows = doc.createDocumentFragment()
    const highlightRows = doc.createDocumentFragment()
    const visibilityRows = doc.createDocumentFragment()
    const graphRows = new Set([...program.graphs, ...program.sliders, ...program.measurements].map(object => object.row))
    numbers.style.width = `${Math.max(3, String(lineCount).length + 2)}ch`

    for (let row = 1; row <= lineCount; row++) {
      const visibilityRow = doc.createElement('div')
      visibilityRow.className = 'editor-visibility-row'
      if (graphRows.has(row)) {
        const button = doc.createElement('button')
        button.className = 'editor-visibility-toggle'
        button.setAttribute('type', 'button')
        button.setAttribute('aria-label', `Show geometry on line ${row}`)
        button.setAttribute('aria-haspopup', 'dialog')
        button.setAttribute('aria-controls', 'object-attributes')
        button.setAttribute('aria-expanded', 'false')
        bindAttributePress(button, events.signal, () => onToggleVisibility(row), () => onAttributes?.(row, button))
        visibilityRow.append(button)
      }
      visibilityRow.addEventListener('click', event => {
        if (visibilityRow.firstElementChild?.contains(event.target as Node)) return
        onSelectRow?.(row, selectionMode(event))
      }, { signal: events.signal })
      visibilityRows.append(visibilityRow)
      const marker = createLineNumber(row, errors.get(row), !!onSelectRow)
      if (onSelectRow && !graphRows.has(row) && !errors.has(row)) marker.setAttribute('aria-label', `Select line ${row}`)
      if (onSelectRow) {
        marker.addEventListener('pointerdown', event => event.preventDefault(), { signal: events.signal })
        marker.addEventListener('click', event => onSelectRow(row, selectionMode(event)), { signal: events.signal })
      }
      for (const target of [visibilityRow, marker]) {
        target.addEventListener('contextmenu', event => {
          const button = visibilityRow.firstElementChild as HTMLButtonElement | null
          if (event.defaultPrevented || !button) return
          event.preventDefault()
          onAttributes?.(row, button)
        }, { signal: events.signal })
      }
      numberRows.append(marker)
      const value = program.lineValues.get(row)
      const showResult = value && isComplexDomain(value) || value?.kind === 'number' || value?.kind === 'angle' || value?.kind === 'list' || value?.kind === 'polygon' ||
        (program.dependencyGraph.dependencies.get(row)?.size ?? 0) > 0
      const center = program.triangleCenterIndices?.get(row)
      const satisfaction = program.restrictionSatisfaction?.get(row)
      const label = center === undefined ? undefined : triangleCenterLabel(center)
      resultRows.append(createResultRow(row, satisfaction === undefined ? showResult ? value : undefined :
        { kind: 'number', value: satisfaction }, label, satisfaction))
      const highlightRow = doc.createElement('div')
      highlightRow.className = 'editor-highlight-row'
      highlightRows.append(highlightRow)
    }
    numbers.replaceChildren(numberRows)
    results.replaceChildren(resultRows)
    highlights.replaceChildren(highlightRows)
    visibility.replaceChildren(visibilityRows)
    setAttributes(attributes)
  }

  function setAttributes(attributes: ReadonlyMap<number, ObjectAttributes>) {
    Array.from(visibility.children).forEach((element, index) => {
      const button = element.children[0] as HTMLElement | undefined
      if (!button) return
      const value = attributes.get(index + 1) ?? defaultAttributes
      button.setAttribute('aria-pressed', String(!value.hidden))
      button.style.setProperty('--object-color', value.color)
    })
  }

  function selectionMode(event: MouseEvent): RowSelectionMode {
    return event.shiftKey ? 'range' : event.ctrlKey || event.metaKey ? 'toggle' : 'replace'
  }

  function createLineNumber(row: number, error?: LineError, selectable = false): HTMLElement {
    const marker = doc.createElement(error || selectable ? 'button' : 'span')
    marker.className = error ? `editor-line-number has-error has-${error.kind}-error` : 'editor-line-number'
    marker.textContent = String(row)
    if (error) {
      marker.setAttribute('type', 'button')
      marker.dataset.error = error.message
      marker.dataset.errorKind = error.kind
      marker.setAttribute('aria-label', `Line ${row}: ${diagnosticLabel(error)}`)
      marker.setAttribute('aria-describedby', tooltip.id)
    } else if (selectable) {
      marker.setAttribute('type', 'button')
      marker.setAttribute('aria-label', `Select object on line ${row}`)
    } else marker.setAttribute('aria-hidden', 'true')
    if (selectable) marker.dataset.selectable = 'true'
    return marker
  }

  function createResultRow(row: number, value?: Value, center?: string, satisfaction?: number): HTMLElement {
    const resultRow = doc.createElement('div')
    resultRow.className = 'editor-result-row'
    if (value) {
      const percentage = satisfaction === undefined ? undefined : satisfaction === 100 ? '100%' :
        `${Math.min(99.999999, satisfaction).toFixed(6).replace(/\.?0+$/, '')}%`
      const fullValue = satisfaction === undefined ? formatValue(value, String) : `${satisfaction}%`
      const type = satisfaction === undefined ? resultType(value) : 'Restriction satisfaction'
      fullResults.set(row, { heading: `Line ${row} · ${type}`, text: fullValue, note: center })
      const tag = doc.createElement('span')
      tag.className = 'editor-result'
      tag.dataset.kind = percentage !== undefined ? 'restriction' : value.kind === 'curve' ? value.equation.kind : value.kind
      const body = doc.createElement('span')
      body.className = 'editor-result-body'
      const label = doc.createElement('span')
      label.className = 'editor-result-text'
      label.textContent = percentage ?? (value.kind === 'number' && center ? center : `${value.kind === 'number' ? '≈ ' : ''}${formatValue(value)}`)
      body.append(label)
      tag.append(body)
      tag.setAttribute('role', 'group')
      tag.setAttribute('aria-label', `Line ${row} result: ${fullValue}${center ? ` — ${center}` : ''}`)
      body.setAttribute('aria-hidden', 'true')
      resultRow.append(tag)
    }
    return resultRow
  }

  function selectRows(rows: number[]) {
    const selected = new Set(rows)
    for (const column of [visibility, numbers, results, highlights]) {
      Array.from(column.children).forEach((element, index) => {
        element.classList.toggle('is-selected', selected.has(index + 1))
        if ((element as HTMLElement).dataset.selectable) element.setAttribute('aria-pressed', String(selected.has(index + 1)))
      })
    }
  }

  function syncScroll(scroller: HTMLElement, size: HTMLElement) {
    const rows = Array.from(results.children)
    const annotationWidth = rows.reduce((width, row) => Math.max(width, (row.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0), 0)
    // Update the scroll range before measuring the native scroll viewport.
    size.style.paddingRight = `${annotationWidth + (annotationWidth ? editorSpacing.annotationGap : 0) + editorSpacing.scrollAllowance}px`
    completions.style.paddingRight = size.style.paddingRight
    for (const lines of [visibility, numbers, results, highlights]) {
      lines.style.transform = `translateY(${-scroller.scrollTop}px)`
    }
    for (const column of [visibilityColumn, gutter, resultColumn, highlightColumn]) {
      column.style.height = `${scroller.clientHeight}px`
    }
    for (const column of [resultColumn, highlightColumn]) {
      column.style.width = `${scroller.clientWidth}px`
    }
    const range = size.firstChild ? doc.createRange() : undefined
    const left = range ? scroller.getBoundingClientRect().left : 0
    rows.forEach((row, index) => {
      const tag = row.firstElementChild as HTMLElement | null
      if (!tag) return
      if (range) {
        range.setStart(size.firstChild!, lineEnds[index])
        range.collapse(true)
        const suffix = completions.children[index]?.children[1]
        const lineEnd = suffix?.textContent ? suffix.getBoundingClientRect().right - left :
          range.getBoundingClientRect().left - left
        const tagLeft = annotationLeft(lineEnd, scroller.clientWidth, tag.offsetWidth)
        tag.style.left = `${tagLeft}px`
        row.classList.toggle('is-right-clipped', tagLeft + tag.offsetWidth > scroller.clientWidth)
      }
    })
    errorTooltip.hide()
  }

  function revealRows(scroller: HTMLElement, size: HTMLElement, rows: number[]) {
    const lineHeight = (numbers.children[0] as HTMLElement | undefined)?.offsetHeight ?? 0
    if (!rows.length || !lineHeight || !scroller.clientHeight) return
    const top = (Math.min(...rows) - 1) * lineHeight
    if (top < scroller.scrollTop) scroller.scrollTop = top
    else if (top + lineHeight > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top + lineHeight - scroller.clientHeight
    syncScroll(scroller, size)
  }

  return { render, setAttributes, selectRows, syncScroll, revealRows, openAtRow,
    dismissOverlays() { resultMenu.close(); errorTooltip.hide() },
    dispose() {
      events.abort()
      lifetime.abort()
      unsubscribe()
      resultMenu.dispose()
      errorTooltip.dispose()
    },
  }
}
