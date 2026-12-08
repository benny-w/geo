/* Degree controls, invalidation, canvas selection, and wizard cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, canvasFixture, emit, startApp } from './helpers/app-fixture.mjs'
const { createMovingPointsWizard } = await import(moduleUrl('src/ui/moving-points/index.ts'))

function controls(doc) {
  const make = (tag, className) => Object.assign(doc.createElement(tag), { className })
  const element = make('aside', 'moving-points-wizard'), toggle = make('button', 'moving-points-open')
  const form = make('form'), driver = make('select', 'moving-points-driver'), degree = make('input', 'moving-points-degree')
  const path = make('div', 'moving-points-path'), selected = make('button', 'moving-points-selected')
  const fixed = make('input', 'moving-points-fixed'), badges = make('input', 'moving-points-badges')
  const submit = make('button', 'moving-points-compute'), status = make('output', 'moving-points-status')
  const results = make('div', 'moving-points-results'), close = make('button', 'moving-points-close')
  element.hidden = true; fixed.checked = false; badges.checked = true; degree.value = '1'
  form.append(driver, degree, selected, submit, path)
  element.append(form, fixed, badges, status, results, close)
  return { element, toggle, form, driver, degree, path, selected, fixed, badges, submit, status, results, close }
}

function component(t) {
  const { panel } = editorFixture(), doc = panel.ownerDocument, f = controls(doc)
  let drivers = [{ row: 4, name: 'P', label: 'P', pathLabel: 'c (conic)', baseDegree: 2 }]
  let selectedRows = [], calls = [], badgeEntries = [], selection
  const entries = [
    { row: 1, name: 'c', kind: 'conic', status: 'exact', degree: 0, reason: 'Fixed' },
    { row: 4, name: 'P', kind: 'point', status: 'exact', degree: 2, reason: 'Animated point' },
    { row: 5, name: 'g', kind: 'line', status: 'bound', degree: 3, reason: 'Join' },
    { row: 6, name: 'Q', kind: 'point', status: 'unsupported', reason: 'Controlled by Restrict()' },
  ]
  const ui = createMovingPointsWizard(f.element, f.toggle, {
    open() {}, drivers: () => drivers, selectedRows: () => selectedRows,
    analyze(row, degree) { calls.push([row, degree]); return { entries } },
    select(row) { selection = row }, badges(value) { badgeEntries = value },
  })
  t.after(() => ui.dispose())
  return { ...f, doc, ui, entries, calls,
    setDrivers(value) { drivers = value }, setSelected(value) { selectedRows = value },
    badgeEntries: () => badgeEntries, selection: () => selection,
    compute() { emit(f.form, 'submit') }, open() { emit(f.toggle, 'click') } }
}

test('defaults follow the chosen path and validation rejects blank, fractional, odd and nonpositive conic degrees', t => {
  const f = component(t); f.open()
  assert.equal(f.degree.value, '2')
  assert.equal(f.degree.step, '2')
  for (const value of ['', '0', '-2', '1', '3', '2.5', 'Infinity', '9007199254740992']) {
    f.degree.value = value; f.compute()
    assert.equal(f.degree.getAttribute('aria-invalid'), 'true', value)
    assert.match(f.status.textContent, /multiple of 2/)
    assert.equal(f.calls.length, 0)
  }
  f.degree.value = '4'; f.compute()
  assert.deepEqual(f.calls, [[4, 4]])
  assert.equal(f.degree.getAttribute('aria-invalid'), null)
})

test('results distinguish bounds and unknowns, select objects, filter fixed objects, and toggle badges', t => {
  const f = component(t); f.open(); f.compute()
  assert.equal(f.results.children.length, 3)
  assert.match(f.results.textContent, /deg ≤ 3/)
  assert.match(f.results.textContent, /Unknown.*Controlled by Restrict/)
  assert.deepEqual(f.badgeEntries().map(entry => entry.row), [4, 5])
  emit(f.results.children[1], 'click'); assert.equal(f.selection(), 5)
  f.fixed.checked = true; emit(f.fixed, 'change')
  assert.equal(f.results.children.length, 4)
  assert.deepEqual(f.badgeEntries().map(entry => entry.row), [1, 4, 5])
  f.badges.checked = false; emit(f.badges, 'change')
  assert.deepEqual(f.badgeEntries(), [])
  f.degree.value = '6'; emit(f.degree, 'input')
  assert.equal(f.results.children.length, 0)
})

test('document changes clear stale results, retain degree for the surviving named driver, and disable an empty driver list', t => {
  const f = component(t); f.open(); f.degree.value = '6'; f.compute()
  f.setDrivers([{ row: 8, name: 'P', label: 'P', pathLabel: 'c (conic)', baseDegree: 2 }]); f.ui.invalidate()
  assert.equal(f.driver.value, '8')
  assert.equal(f.degree.value, '6')
  assert.equal(f.results.children.length, 0)
  assert.deepEqual(f.badgeEntries(), [])
  f.setDrivers([]); f.ui.invalidate()
  assert.equal(f.submit.disabled, true)
  assert.equal(f.driver.disabled, true)
  assert.match(f.path.textContent, /No eligible point/)
})

test('selected driver, Escape, focus return and disposal work without retaining result listeners', t => {
  const f = component(t)
  f.setDrivers([
    { row: 4, name: 'P', label: 'P', pathLabel: 'c (conic)', baseDegree: 2 },
    { row: 8, name: 'Q', label: 'Q', pathLabel: 'g (line)', baseDegree: 1 },
  ])
  f.setSelected([8]); f.open()
  assert.equal(f.driver.value, '8'); assert.equal(f.degree.value, '1')
  f.setSelected([4]); emit(f.selected, 'click')
  assert.equal(f.driver.value, '4'); assert.equal(f.degree.value, '2')
  f.compute(); const old = f.results.children[0]
  emit(f.element, 'keydown', { key: 'Escape' })
  assert.equal(f.element.hidden, true)
  assert.equal(f.doc.activeElement, f.toggle)
  assert.deepEqual(f.badgeEntries(), [])
  emit(old, 'click'); assert.equal(f.selection(), undefined)
  f.ui.dispose(); f.open(); assert.equal(f.element.hidden, true)
})

test('sidebar integrates with the live document, canvas degrees, edits, and other wizards without changing source', t => {
  let session
  t.after(() => session?.())
  const browser = browserFixture(t), f = editorFixture('A=(0,0)\nB=(4,0)\ng=Line(A,B)\nP=Point(g)\nM=Midpoint(A,P)')
  const m = controls(f.panel.ownerDocument), { canvas, calls } = canvasFixture()
  canvas.ownerDocument = f.panel.ownerDocument
  canvas.focus = () => { canvas.ownerDocument.activeElement = canvas }
  const selectors = {
    canvas, '.equation-panel': f.panel, '.object-attributes': f.popup, '.toolbar': f.toolbar,
    '.number-input': f.numberInput, '.axes-toggle': f.axesToggle, '.canvas-menu': f.canvasMenu,
    '.canvas-sliders': canvas.ownerDocument.createElement('div'),
    '.configuration-wizard': f.wizard, '.configuration-open': f.wizardToggle,
    '.asymptote-wizard': f.asymptote, '.asymptote-open': f.asymptoteToggle, '.asymptote-preview-badge': f.asymptoteBadge,
    '.moving-points-wizard': m.element, '.moving-points-open': m.toggle,
  }
  session = startApp({ querySelector: selector => selectors[selector] ?? null })
  canvas.focus()
  emit(canvas.ownerDocument, 'keydown', { key: 'm', shiftKey: true })
  assert.equal(m.element.hidden, false, 'Shift+M opens the wizard')
  emit(m.form, 'submit'); browser.flush()
  assert.match(m.results.textContent, /P.*deg 1/)
  assert.match(m.results.textContent, /M.*deg/)
  assert.ok(calls.some(call => call[0] === 'fillText' && call[1] === '1'), 'degree badge rendered')
  assert.equal(f.input.value.trim(), 'A=(0,0)\nB=(4,0)\ng=Line(A,B)\nP=Point(g)\nM=Midpoint(A,P)')
  f.input.value = 'A=(0,0)\nB=(4,0)\ng=Line(A,B)\nP=Point(g)\nM=Midpoint(A,P)\nN=Midpoint(B,P)\nQ=P'
  emit(f.input, 'input')
  assert.equal(m.results.children.length, 0)
  emit(m.form, 'submit'); assert.match(m.results.textContent, /N/)
  emit(m.results.children.find(button => button.textContent.startsWith('Q')), 'click')
  emit(m.selected, 'click')
  assert.equal(m.driver.value, '4', 'selected point aliases choose their original driver')
  assert.equal(m.status.textContent, '')
  emit(f.wizardToggle, 'click')
  assert.equal(m.element.hidden, true)
  assert.equal(f.wizard.hidden, false)
})

test('wizard controls have explicit labels and live output in static markup', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /role="menuitem" class="moving-points-open"/)
  assert.match(html, /label for="moving-points-driver"/)
  assert.match(html, /label for="moving-points-degree"/)
  assert.match(html, /class="moving-points-status" role="status" aria-live="polite"/)
})
