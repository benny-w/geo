/* Complete selections feed tools directly; incomplete selections start a fresh session. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emit, pointApp } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'
const { defaultSettings, getSettings, updateSettings, validateSettings, saveSettings, loadSettings } = await import(moduleUrl('src/settings/model.ts'))

function click(app, x, y = 320, add = false) {
  for (const type of ['pointerdown', 'pointerup']) emit(app.canvas, type, { button: 0, pointerId: 1, clientX: x, clientY: y, shiftKey: add })
}
const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, i) => row.classList.contains('is-selected') ? [i + 1] : [])

test('custom tool layouts retain Select, automatic returns, editor focus, and its shortcut', t => {
  const before = structuredClone(getSettings())
  const settings = structuredClone(before)
  settings.toolbar = [{ name: 'Points', buttons: ['point'] }]
  settings.canvas.returnToSelect = true
  settings.editor.selectOnFocus = true
  updateSettings(settings); t.after(() => updateSettings(before))
  const app = pointApp(t, 'A=(0,0)')
  const point = () => app.toolbar.querySelector('[data-choice="point"]')
  const move = () => app.tools.pointer
  assert.equal(app.toolbar.firstElementChild, move())
  click(app, 500)
  assert.deepEqual(selected(app), [1])
  emit(point(), 'click'); click(app, 620)
  const completed = app.input.value
  assert.equal(app.commandDialog.hidden, true)
  click(app, 500)
  assert.deepEqual(selected(app), [1])
  assert.equal(app.input.value, completed)
  emit(point(), 'click')
  app.input.focus(); emit(app.input, 'focus')
  assert.equal(app.commandDialog.hidden, true)
  emit(point(), 'click')
  app.canvas.focus(); emit(app.input.ownerDocument, 'keydown', { key: 'v' })
  assert.equal(app.commandDialog.hidden, true)
  assert.equal(move().attributes['aria-pressed'], 'true')
  click(app, 500)
  assert.deepEqual(selected(app), [1])
})

for (const tool of ['line', 'ray', 'circle', 'angleBisector', 'polygon']) {
  test(`${tool} uses selection order and completes with no bar as one undo step`, t => {
    const source = 'A=(0,0)\nB=(2,0)\nC=(1,2)'
    const app = pointApp(t, source)
    click(app, 620)
    click(app, 500, 320, true)
    const three = ['angleBisector', 'polygon'].includes(tool)
    if (three) click(app, 560, 200, true)
    app.tools[tool].focus()
    emit(app.tools[tool], 'click')
    const command = { line: 'Line', ray: 'Ray', circle: 'Circle', angleBisector: 'AngleBisector', polygon: 'Polygon' }[tool]
    assert.ok(app.input.value.includes(`${command}(B, A${three ? ', C' : ''})`), app.input.value)
    assert.equal(app.commandDialog.hidden, true)
    assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
    const doc = app.input.ownerDocument
    assert.equal(doc.activeElement === app.canvas, true)
    emit(doc, 'keydown', { key: 'z', ctrlKey: true })
    assertEditorSource(app.input, source)
    assert.equal(app.commandFields.step.textContent, 'Step 1')
    assert.equal(app.commandDialog.hidden, false)
    assert.equal(app.toolbar.querySelector(`[data-choice="${tool}"]`).attributes['aria-checked'], 'true')
    emit(doc, 'keydown', { key: 'z', ctrlKey: true })
    assert.equal(app.commandDialog.hidden, true)
    assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
    assertEditorSource(app.input, source)
    app.undo(true)
    assert.ok(app.input.value.includes(`${command}(B, A`))
  })
}

test('deselecting and reselecting moves an input to the end of selection order', t => {
  const app = pointApp(t, 'A=(0,0)\nB=(2,0)')
  click(app, 500); click(app, 620, 320, true)
  click(app, 500, 320, true); click(app, 500, 320, true)
  emit(app.tools.ray, 'click')
  assert.match(app.input.value, /Ray\(B, A\)/)
})

for (const tool of ['tangent', 'polar', 'foot', 'parabola']) {
  test(`${tool} reorders different object types`, t => {
    const conic = tool === 'tangent' || tool === 'polar'
    const source = `P=(3,2)\nc=${conic ? 'Circle((0,0),1)' : 'Line((0,0),(1,0))'}`
    const app = pointApp(t, source)
    app.canvas.getContext().isPointInStroke = () => true
    click(app, 500, conic ? 260 : 320)
    click(app, 680, 200, true)
    emit(app.tools[tool], 'click')
    const command = { tangent: 'Tangent', polar: 'Polar', foot: 'Foot', parabola: 'Parabola' }[tool]
    assert.ok(app.input.value.includes(`${command}(P, c`), app.input.value)
    assert.equal(app.commandDialog.hidden, true)
    app.undo(); assertEditorSource(app.input, source)
  })
}

for (const points of [1, 3]) {
  test(`line rejects ${points} selected points and clears the selection`, t => {
    const source = 'A=(0,0)\nB=(2,0)\nC=(1,2)'
    const app = pointApp(t, source)
    click(app, 500)
    if (points === 3) { click(app, 620, 320, true); click(app, 560, 200, true) }
    emit(app.tools.line, 'click')
    assertEditorSource(app.input, source)
    assert.deepEqual(selected(app), [])
    assert.equal(app.commandDialog.hidden, false)
  })
}

test('unnamed selected points are named with the construction in one undo step', t => {
  const source = '(0,0)\n(2,0)'
  const app = pointApp(t, source)
  click(app, 620); click(app, 500, 320, true)
  emit(app.tools.line, 'click')
  assert.match(app.input.value, /Line\(A, B\)/)
  app.undo(); assertEditorSource(app.input, source)
})

test('undo reopens a searched tool and the replacement construction still runs once', t => {
  const source = 'A=(0,0)\nB=(2,0)'
  const app = pointApp(t, source)
  app.edit(`${source}\nn=7`)
  click(app, 500); click(app, 620, 320, true)
  const { input, results } = app.toolSearch
  input.focus(); emit(input, 'focus')
  emit(results.children.map(row => row.firstElementChild).find(item => item.dataset.tool === 'line'), 'click', { detail: 1 })
  const doc = input.ownerDocument
  assert.match(app.input.value, /Line\(A, B\)/)
  assert.equal(doc.activeElement === app.canvas, true)
  emit(doc, 'keydown', { key: 'z', ctrlKey: true })
  assertEditorSource(app.input, `${source}\nn=7`)
  assert.equal(app.commandFields.step.textContent, 'Step 1')
  click(app, 620); click(app, 500)
  assert.match(app.input.value, /Line\(B, A\)/)
  assert.equal(app.commandDialog.hidden, true)
  emit(doc, 'keydown', { key: 'z', ctrlKey: true })
  emit(doc, 'keydown', { key: 'z', ctrlKey: true })
  assertEditorSource(app.input, `${source}\nn=7`)
  assert.equal(app.commandDialog.hidden, true)
  app.tools.pointer.focus()
  emit(doc, 'keydown', { key: 'z', ctrlKey: true })
  assertEditorSource(app.input, source)
})

for (const command of ['Orthocenter', 'ClosestPoint']) {
  test(`catalog ${command} accepts complete selections without opening its bar`, t => {
    const before = structuredClone(getSettings())
    const settings = structuredClone(before)
    settings.toolbar = [{ name: 'Tool', buttons: [`command:${command}`] }]
    updateSettings(settings); t.after(() => updateSettings(before))
    const source = command === 'Orthocenter' ? 'A=(0,0)\nB=(2,0)\nC=(1,2)' : 'A=(0,0)\nc=Line((0,2),(1,2))'
    const app = pointApp(t, source)
    app.canvas.getContext().isPointInStroke = () => true
    if (command === 'Orthocenter') {
      click(app, 620); click(app, 500, 320, true); click(app, 560, 200, true)
    } else { click(app, 500, 200); click(app, 500, 320, true) }
    const button = app.toolbar.querySelector('.tool-primary')
    button.focus()
    emit(button, 'click')
    assert.ok(app.input.value.includes(command === 'Orthocenter' ? 'Orthocenter(B, A, C)' : 'ClosestPoint(A, c)'), app.input.value)
    assert.equal(app.commandDialog.hidden, true)
    const doc = app.input.ownerDocument
    emit(doc, 'keydown', { key: 'z', metaKey: true })
    assertEditorSource(app.input, source)
    assert.equal(app.commandDialog.hidden, false)
    assert.equal(app.commandFields.heading.textContent, button.attributes['aria-label'])
    assert.equal(app.commandFields.step.textContent, 'Step 1')
    assert.equal(button.attributes['aria-pressed'], 'true')
    emit(doc, 'keydown', { key: 'z', metaKey: true })
    assert.equal(app.commandDialog.hidden, true)
  })
}

for (const enabled of [true, false]) {
  test(`editor focus switches to select mode with setting ${enabled}`, t => {
    const before = structuredClone(getSettings())
    const settings = structuredClone(before); settings.editor.selectOnFocus = enabled
    updateSettings(settings); t.after(() => updateSettings(before))
    const app = pointApp(t, '')
    emit(app.tools.line, 'click')
    click(app, 500)
    const provisional = app.input.value
    app.input.focus(); emit(app.input, 'focus')
    assert.equal(app.input.ownerDocument.activeElement, app.input)
    assert.equal(app.tools.pointer.attributes['aria-pressed'], String(enabled))
    assert.equal(app.commandDialog.hidden, enabled)
    assert.equal(app.input.value, enabled ? '' : provisional)
    app.dispose()
    emit(app.input, 'focus')
  })
}

test('focus preference defaults on, validates older settings, and persists off', t => {
  const before = structuredClone(getSettings()); t.after(() => updateSettings(before))
  const settings = defaultSettings()
  assert.equal(settings.editor.selectOnFocus, true)
  delete settings.editor.selectOnFocus
  assert.equal(validateSettings(settings).editor.selectOnFocus, true)
  settings.editor.selectOnFocus = 'yes'
  assert.equal(validateSettings(settings), undefined)
  settings.editor.selectOnFocus = false
  updateSettings(settings)
  let saved
  saveSettings({ setItem(_key, value) { saved = value } })
  updateSettings(defaultSettings()); loadSettings({ getItem() { return saved } })
  assert.equal(getSettings().editor.selectOnFocus, false)
})

test('Point always waits for a canvas click even with a selected curve', t => {
  const source = 'c=Circle((0,0),2)'
  const app = pointApp(t, source)
  const ctx = app.canvas.getContext()
  ctx.isPointInStroke = () => true
  click(app, 620)
  assert.deepEqual(selected(app), [1])
  emit(app.tools.point, 'click')
  assertEditorSource(app.input, source)
  assert.deepEqual(selected(app), [])
  assert.equal(app.commandDialog.hidden, false)
  assert.equal(app.tools.point.attributes['aria-pressed'], 'true')
  ctx.isPointInStroke = () => false
  click(app, 680, 200)
  assertEditorSource(app.input, `${source}\nA = (3, 2)`)
  app.undo(); assertEditorSource(app.input, source)
})

test('invalid catalog inputs roll back naming and open a fresh bar', t => {
  const before = structuredClone(getSettings())
  const settings = structuredClone(before)
  settings.toolbar = [{ name: 'Tool', buttons: ['command:Orthocenter'] }]
  updateSettings(settings); t.after(() => updateSettings(before))
  const source = '(0,0)\n(1,0)\n(2,0)'
  const app = pointApp(t, source)
  click(app, 500); click(app, 560, 320, true); click(app, 620, 320, true)
  emit(app.toolbar.querySelector('.tool-primary'), 'click')
  assertEditorSource(app.input, source)
  assert.deepEqual(selected(app), [])
  assert.equal(app.commandDialog.hidden, false)
})
