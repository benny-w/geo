/* Wizard discovery, browsing, history, cancellation, and listener cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource, editorFixture } from './helpers/editor-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'

const { createConfigurationWizard } = await import(moduleUrl('src/ui/configuration/index.ts'))

async function finished(app) {
  const deadline = Date.now() + 5000
  while (app.wizard.attributes['aria-busy'] === 'true' && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.notEqual(app.wizard.attributes['aria-busy'], 'true', 'search finishes')
}

function search(app, conditions) {
  app.wizardInput.value = conditions
  emit(app.wizardInput, 'input')
  emit(app.wizardForm, 'submit')
}

test('remounting the same sidebar restores only the current project draft', () => {
  const { wizard, wizardToggle, wizardInput, wizardClose, wizardAlignment, wizardSymmetries } = editorFixture('')
  const { direction, first, second } = wizardAlignment
  const { rotations, reflections, translations } = wizardSymmetries
  const actions = { open() {}, pointReferences: () => ['A', 'B'] }
  let sidebar = createConfigurationWizard(wizard, wizardToggle, actions)
  emit(wizardToggle, 'click')
  wizardInput.value = 'AB==6'
  emit(wizardInput, 'input')
  rotations.checked = reflections.checked = translations.checked = true
  direction.value = 'horizontal'
  emit(direction, 'change')
  first.value = 'A'
  second.value = 'B'
  emit(wizardClose, 'click')
  emit(wizardToggle, 'click')
  assert.equal(wizardInput.value, 'AB==6')
  const draft = sidebar.getDraft()
  sidebar.dispose()
  assert.notEqual(wizard.querySelector('.configuration-conditions'), wizardInput, 'a new project uses a fresh text undo buffer')

  sidebar = createConfigurationWizard(wizard, wizardToggle, actions)
  emit(wizardToggle, 'click')
  assert.equal(wizard.querySelector('.configuration-conditions').value, '')
  assert.deepEqual([direction.value, first.value, second.value], ['', '', ''])
  assert.deepEqual([rotations.checked, reflections.checked, translations.checked], [false, false, false])
  sidebar.dispose()

  sidebar = createConfigurationWizard(wizard, wizardToggle, actions, draft)
  emit(wizardToggle, 'click')
  assert.equal(wizard.querySelector('.configuration-conditions').value, 'AB==6')
  assert.deepEqual([direction.value, first.value, second.value], ['horizontal', 'A', 'B'])
  assert.equal(rotations.disabled, true)
  assert.deepEqual([rotations.checked, reflections.checked, translations.checked], [false, true, true])
  direction.value = ''
  emit(direction, 'change')
  assert.equal(rotations.checked, true)
  sidebar.dispose()
})

test('toolbar opens the sidebar; browsing candidates changes geometry in one undo step and saves exact inputs', async t => {
  const entries = new Map(), storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'A=Point()\nB=Point()\nC=Point()\nDistance(A,B)'
  let app = pointApp(t, source, storage)
  const initialDots = app.dots()
  emit(app.wizardToggle, 'click')
  assert.equal(app.wizard.hidden, false)
  assert.equal(app.wizardToggle.attributes['aria-expanded'], 'true')
  search(app, 'AB=6\nAC==4\nBC>=2')
  await finished(app)
  assert.equal(app.wizardResults.children.length, 20)
  assert.equal(app.wizardStatus.textContent, '≥ 20 configurations found')
  assert.equal(app.wizardProgress.value, 1)
  assert.equal(app.wizardProgress.hidden, false)
  app.browser.observers[0].callback()
  assert.deepEqual(app.dots(), initialDots, 'search itself has no geometry side effects')
  emit(app.wizardResults.children[0], 'click')
  const first = app.dots()
  assert.notDeepEqual(first, initialDots)
  assert.equal(app.wizardResults.children[0].attributes['aria-pressed'], 'true')
  emit(app.wizardResults.children[1], 'click')
  const second = app.dots()
  assert.notDeepEqual(second, first)
  assertEditorSource(app.input, source)
  app.undo()
  assert.deepEqual(app.dots(), first)
  assert.equal(app.wizardResults.children.length, 0, 'undo invalidates stale candidates')
  app.undo()
  assert.deepEqual(app.dots(), initialDots)
  app.undo(true)
  assert.deepEqual(app.dots(), first)
  app.flush()
  app.dispose()
  app = pointApp(t, '', storage)
  assert.deepEqual(app.dots(), first)
  assert.equal(app.errors.textContent, '')
  app.dispose()
})

test('empty searches report no configurations; syntax diagnostics stay in the sidebar', async t => {
  const app = pointApp(t, 'A=Point()')
  search(app, 'A.x==1\nA.x==2')
  await finished(app)
  assert.equal(app.wizardResults.children.length, 0)
  assert.equal(app.wizardStatus.textContent, 'No configurations found.')
  assert.equal(app.wizardProgress.value, 1)
  search(app, 'A.x==1\nA.y==')
  await finished(app)
  assert.match(app.wizardStatus.textContent, /Line 2:/)
  assert.equal(app.wizardProgress.hidden, true)
  assert.equal(app.errors.textContent, '')
  assertEditorSource(app.input, 'A=Point()')
})

test('condition edits, source edits, stop, close and disposal cancel pending results', async t => {
  const app = pointApp(t, 'A=Point()\nB=Point()')
  for (const cancel of [
    () => emit(app.wizardInput, 'input'),
    () => app.edit('A=Point()\nB=Point()\nn=1'),
    () => emit(app.wizardForm, 'submit'),
    () => emit(app.wizardClose, 'click'),
  ]) {
    search(app, 'AB==6')
    cancel()
    await new Promise(resolve => setTimeout(resolve, 25))
    assert.equal(app.wizardResults.children.length, 0)
    assert.notEqual(app.wizard.attributes['aria-busy'], 'true')
    assert.equal(app.wizardProgress.hidden, true)
    assert.equal(app.wizardProgress.value, 0)
  }
  emit(app.wizardToggle, 'click')
  assert.equal(app.wizard.hidden, false)
  search(app, 'AB==6')
  app.dispose()
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(app.wizard.hidden, true)
  assert.equal(app.wizardResults.children.length, 0)
  emit(app.wizardToggle, 'click')
  assert.equal(app.wizard.hidden, true, 'disposed listeners do not reopen the sidebar')
})

test('closing the wizard keeps the selected drawing and detaches removed result buttons', async t => {
  const app = pointApp(t, 'A=(0,0)\nB=(1,0)')
  search(app, 'AB==6')
  await finished(app)
  const oldButton = app.wizardResults.children[0]
  emit(oldButton, 'click')
  const selectedSource = app.input.value
  emit(app.wizardClose, 'click')
  emit(oldButton, 'click')
  assert.equal(app.input.value, selectedSource)
  assert.equal(app.wizard.hidden, true)
  app.undo()
  assertEditorSource(app.input, 'A=(0,0)\nB=(1,0)')
})

test('symmetry checkboxes change result counts and invalidate stale choices', async t => {
  const app = pointApp(t, 'A=Point()\nB=Point()\nC=Point()')
  const conditions = 'AB==3\nBC==4\nAC==5'
  search(app, conditions)
  await finished(app)
  assert.equal(app.wizardResults.children.length, 1)
  app.wizardSymmetries.reflections.checked = true
  emit(app.wizardSymmetries.reflections, 'change')
  assert.equal(app.wizardResults.children.length, 0)
  search(app, conditions)
  await finished(app)
  assert.equal(app.wizardResults.children.length, 2)
  app.wizardSymmetries.rotations.checked = true
  emit(app.wizardSymmetries.rotations, 'change')
  search(app, conditions)
  await finished(app)
  assert.equal(app.wizardResults.children.length, 20)
  app.wizardSymmetries.translations.checked = true
  emit(app.wizardSymmetries.translations, 'change')
  assert.equal(app.wizardResults.children.length, 0)
  search(app, conditions)
  emit(app.wizardSymmetries.rotations, 'change')
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(app.wizardResults.children.length, 0)
})

test('aligning a pair of points constrains candidates and treats rotations as equivalent', async t => {
  const app = pointApp(t, 'A=(0,0)\nB=(1,2)\nMidpoint(A,B)\nn=1')
  const { direction, points, first, second } = app.wizardAlignment
  const rotations = app.wizardSymmetries.rotations
  emit(app.wizardToggle, 'click')
  assert.deepEqual(first.children.map(option => option.textContent), ['Choose point', 'A', 'B', 'Row 3'])
  assert.equal(points.hidden, true)

  rotations.checked = true
  direction.value = 'horizontal'
  emit(direction, 'change')
  assert.equal(points.hidden, false)
  assert.equal(rotations.checked, false)
  assert.equal(rotations.disabled, true)
  first.value = second.value = 'B'
  search(app, 'AB==3')
  assert.equal(app.wizardStatus.textContent, 'Choose two different points for alignment.')

  second.value = 'row:3'
  emit(second, 'change')
  search(app, 'AB==3')
  await finished(app)
  assert.equal(app.wizardResults.children.length, 1)
  emit(app.wizardResults.children[0], 'click')
  const [, b, c] = app.dots()
  assert.ok(Math.abs(b[1] - c[1]) < 0.001)
  assert.ok(Math.abs(b[0] - c[0]) > 1)

  direction.value = 'vertical'
  emit(direction, 'change')
  assert.equal(app.wizardResults.children.length, 0)
  search(app, 'AB==3')
  await finished(app)
  assert.equal(app.wizardResults.children.length, 1)
  emit(app.wizardResults.children[0], 'click')
  const [, verticalB, verticalC] = app.dots()
  assert.ok(Math.abs(verticalB[0] - verticalC[0]) < 0.001)
  assert.ok(Math.abs(verticalB[1] - verticalC[1]) > 1)

  app.edit('A=(0,0)\nD=(1,2)')
  assert.deepEqual(second.children.map(option => option.value), ['', 'A', 'D'])
  assert.equal(second.value, '')
  direction.value = ''
  emit(direction, 'change')
  assert.equal(points.hidden, true)
  assert.equal(rotations.checked, true)
  assert.equal(rotations.disabled, false)
})

test('browsing large and small configurations refits zoom in both directions with undo and redo', async t => {
  const app = pointApp(t, 'A=(0,0)\nB=(1,0)\nC=(A+B)/2+(0,1)')
  search(app, 'AB>=1\nAB<=100')
  await finished(app)
  const buttons = app.wizardResults.children
  assert.ok(buttons.length >= 2)
  emit(buttons[0], 'click')
  const small = app.dots()
  const height = dots => Math.abs(dots[2][1] - dots[0][1])
  assert.ok(height(small) > 400, 'the small diagram zooms in to use the canvas')
  let large
  for (let i = 1; i < buttons.length; i++) {
    emit(buttons[i], 'click')
    const dots = app.dots()
    if (height(dots) < height(small) / 2) { large = dots; break }
  }
  assert.ok(large, 'a larger configuration requires a wider view')
  emit(buttons[0], 'click')
  assert.deepEqual(app.dots(), small, 'returning to the small configuration restores its fitted zoom')
  app.undo()
  assert.deepEqual(app.dots(), large)
  app.undo(true)
  assert.deepEqual(app.dots(), small)
})
