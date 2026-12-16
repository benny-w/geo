/* Label gestures keep geometry and view intact, retain attachments, and share appearance history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

function setup(t, source, storage) {
  const app = attributeApp(t, source, storage)
  const ctx = app.canvas.getContext()
  let labels = [], circle
  const states = [], keys = ['font', 'textAlign', 'textBaseline', 'lineJoin', 'lineWidth', 'strokeStyle', 'fillStyle', 'globalAlpha']
  ctx.globalAlpha = 1
  ctx.save = () => states.push(Object.fromEntries(keys.map(key => [key, ctx[key]])))
  ctx.restore = () => Object.assign(ctx, states.pop())
  const arc = ctx.arc
  ctx.arc = (...args) => { circle = args; arc(...args) }
  ctx.isPointInPath = (x, y) => !!circle && Math.hypot(x - circle[0], y - circle[1]) <= circle[2]
  ctx.fillText = (text, x, y) => labels.push({ text, x, y, align: ctx.textAlign })
  ctx.beginPath = () => { circle = undefined }
  return Object.assign(app, {
    render() { labels = []; app.browser.flush(); return { labels } },
    select(rows) {
      rows.forEach((row, index) => emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 }))
    },
    gesture(from, to, finish = 'pointerup') {
      for (const [type, position] of [['pointerdown', from], ['pointermove', to], [finish, to]]) {
        app.pointer(type, position[0] + 100, position[1] + 20)
      }
    },
  })
}
const labelNamed = (frame, text) => frame.labels.find(label => label.text === text)
const grab = label => [label.x + (label.align === 'right' ? -4 : 4), label.y - 6]
const shift = (point, dx, dy) => [point[0] + dx, point[1] + dy]
const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
  row.classList.contains('is-selected') ? [index + 1] : [])

test('fixed triangle labels pick and drag at their rendered positions, undo, and restore', t => {
  const entries = new Map(), storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'A=(0,3)\nB=(-2,0)\nC=(2,0)\nPolygon(A,B,C)'
  const app = setup(t, source, storage)
  const initial = labelNamed(app.render(), 'B'), from = grab(initial)
  assert.deepEqual(initial, { text: 'B', x: 284, y: 296, align: 'left' })
  app.gesture(from, from)
  assert.deepEqual(selected(app), [2])
  app.gesture(from, shift(from, -30, 20))
  const moved = labelNamed(app.render(), 'B')
  assert.deepEqual(moved, { ...initial, x: initial.x - 30, y: initial.y + 20 })
  app.undo()
  assert.deepEqual(labelNamed(app.render(), 'B'), initial)
  app.undo(true)
  assert.deepEqual(labelNamed(app.render(), 'B'), moved)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  // Previously saved automatic settings must not reactivate the layout algorithm.
  const saved = JSON.parse(entries.get('geometryapp.workspace'))
  for (const [, attributes] of [...saved.attributes.named, ...saved.attributes.byLine]) attributes.labelPosition = 'automatic'
  entries.set('geometryapp.workspace', JSON.stringify(saved))
  const restored = setup(t, '', storage)
  const frame = restored.render()
  assert.deepEqual(labelNamed(frame, 'B'), moved)
  assert.deepEqual(labelNamed(frame, 'C'), { text: 'C', x: 524, y: 296, align: 'left' })
  restored.open(2)
  assert.equal(restored.field('label-position'), undefined)
  restored.dispose()
})

test('point label clicks beat underlying geometry and modifier clicks toggle the labeled point', t => {
  const source = 'A=(0,0)\nB=(0.1333,0.1667)\ng=Graph("y=1/6")'
  const app = setup(t, source)
  const from = grab(labelNamed(app.render(), 'A'))
  app.canvas.getContext().isPointInStroke = () => true
  app.gesture(from, from)
  assert.deepEqual(selected(app), [1])
  app.select([2])
  for (const expected of [[1, 2], [2]]) {
    for (const type of ['pointerdown', 'pointerup']) emit(app.canvas, type, {
      button: 0, pointerId: 1, clientX: from[0] + 100, clientY: from[1] + 20, metaKey: true,
    })
    assert.deepEqual(selected(app), expected)
  }
  assertEditorSource(app.input, source)
})

test('point alias labels select their own row and hidden labels do not swallow clicks', t => {
  const app = setup(t, 'A=(0,0)\nQ=A')
  const from = grab(labelNamed(app.render(), 'Q'))
  app.gesture(from, from)
  assert.deepEqual(selected(app), [2])
  app.open(2)
  app.set('label-visible', false)
  app.gesture(from, from)
  assert.deepEqual(selected(app), [1])
})

test('dragging a custom subscript moves the entire label and supports undo and redo', t => {
  const app = setup(t, 'P=(0,0)')
  app.open(1)
  app.set('label', 'A_{52}^2', 'input')
  const before = app.render(), sub = labelNamed(before, '52')
  const from = [sub.x + 4, sub.y - 1]
  app.gesture(from, shift(from, 40, 30))
  const after = app.render()
  for (const text of ['A', '52', '2']) {
    const old = before.labels.findLast(label => label.text === text)
    const moved = after.labels.findLast(label => label.text === text)
    assert.deepEqual([moved.x, moved.y], [old.x + 40, old.y + 30])
  }
  assertEditorSource(app.input, 'P=(0,0)')
  app.undo()
  assert.deepEqual(app.render(), before)
  app.undo(true)
  assert.deepEqual(app.render(), after)
})

for (const zoom of [0.5, 2]) for (const dpr of [1, 3]) {
  test(`label dragging stops at 120 CSS pixels at zoom ${zoom} and DPR ${dpr}`, t => {
    const app = setup(t, 'A=(0,0)')
    app.browser.window.devicePixelRatio = dpr
    emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -Math.log(zoom) / .001, deltaMode: 0 })
    app.select([1])
    const before = labelNamed(app.render(), 'A'), from = grab(before)
    app.gesture(from, shift(from, 400, 300))
    const moved = labelNamed(app.render(), 'A')
    const dx = moved.x - 400, dy = moved.y - 300
    assert.ok(Math.abs(Math.hypot(dx, dy) - 120) < 1e-9)
    assert.ok(Math.abs(dy / dx - 296 / 404) < 1e-9, 'clamping preserves the drag direction')
    assertEditorSource(app.input, 'A=(0,0)')
    app.undo()
    assert.deepEqual(labelNamed(app.render(), 'A'), before)
    app.undo(true)
    assert.deepEqual(labelNamed(app.render(), 'A'), moved)
    app.select([1])
    app.gesture(grab(moved), from)
    const returned = labelNamed(app.render(), 'A')
    assert.ok(Math.hypot(returned.x - before.x, returned.y - before.y) < 1e-9, 'labels can return inside the limit')
  })
}

for (const definition of ['A=(0,0)', 'A=(1-1,0)']) {
  test(`a selected label moves independently of ${definition}, suppresses zoom, and undoes in one step`, t => {
    const app = setup(t, definition)
    app.select([1])
    const before = labelNamed(app.render(), 'A'), from = grab(before)
    app.pointer('pointerdown', from[0] + 100, from[1] + 20)
    emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -1000, deltaMode: 0 })
    app.pointer('pointermove', from[0] + 130, from[1] + 40)
    app.pointer('pointermove', from[0] + 160, from[1] + 60)
    app.pointer('pointerup', from[0] + 160, from[1] + 60)
    const moved = app.render(), label = labelNamed(moved, 'A')
    assert.deepEqual([label.x, label.y], [before.x + 60, before.y + 40])
    assertEditorSource(app.input, definition)
    assert.deepEqual(selected(app), [1])
    app.undo()
    assert.deepEqual(labelNamed(app.render(), 'A'), before)
    app.undo(true)
    assert.deepEqual(labelNamed(app.render(), 'A'), label)
  })
}

test('unselected labels do not capture drags; selected label clicks preserve a group', t => {
  const app = setup(t, 'Anchor=(0,0)\nB=(2,0)')
  // Grab the label beyond the point's selection radius.
  const grabLabel = label => shift(grab(label), 20, 0)
  const before = labelNamed(app.render(), 'Anchor')
  app.gesture(grabLabel(before), shift(grabLabel(before), 60, 40))
  const after = labelNamed(app.render(), 'Anchor')
  assert.deepEqual([after.x, after.y], [before.x + 60, before.y + 40], 'empty-space drag pans')
  app.undo()
  app.select([1, 2])
  const initial = app.render(), from = grabLabel(labelNamed(initial, 'Anchor'))
  app.gesture(from, from)
  assert.deepEqual(selected(app), [1, 2])
  app.gesture(from, shift(from, 50, -40))
  const moved = app.render()
  assert.deepEqual(labelNamed(moved, 'B'), labelNamed(initial, 'B'))
  assertEditorSource(app.input, 'Anchor=(0,0)\nB=(2,0)')
})

for (const finish of ['pointercancel', 'lostpointercapture', 'edit', 'undo', 'dispose']) {
  test(`label movement rolls back on ${finish}`, t => {
    const app = setup(t, 'A=(0,0)')
    app.edit('A=(0,0)\nn=2')
    app.select([1])
    const before = labelNamed(app.render(), 'A'), from = grab(before)
    app.pointer('pointerdown', from[0] + 100, from[1] + 20)
    app.pointer('pointermove', from[0] + 160, from[1] + 60)
    assert.notDeepEqual(labelNamed(app.render(), 'A'), before)
    if (finish === 'edit') app.edit('A=(0,0)\nn=3')
    else if (finish === 'undo') app.undo()
    else if (finish === 'dispose') app.dispose()
    else app.pointer(finish, from[0] + 160, from[1] + 60)
    assert.equal(app.captured.size, 0)
    if (finish !== 'dispose') assert.deepEqual(labelNamed(app.render(), 'A'), before)
    if (finish === 'undo') assertEditorSource(app.input, 'A=(0,0)')
  })
}

test('line labels retain a world attachment through pan, zoom, resize, and point movement', t => {
  const app = setup(t, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)')
  app.open(3)
  app.set('label-visible', true)
  const before = labelNamed(app.render(), 'g'), from = grab(before)
  app.gesture(from, shift(from, -80, -60))
  let frame = app.render(), label = labelNamed(frame, 'g')
  assert.deepEqual([label.x, label.y], [before.x - 80, before.y - 60])
  app.gesture([100, 500], [40, 530])
  frame = app.render()
  assert.deepEqual([labelNamed(frame, 'g').x, labelNamed(frame, 'g').y], [label.x - 60, label.y + 30])
  emit(app.canvas, 'wheel', { clientX: 820, clientY: 350, deltaY: -Math.log(2) / .001, deltaMode: 0 })
  frame = app.render()
  const zoomed = labelNamed(frame, 'g')
  assert.deepEqual([zoomed.x, zoomed.y], [2 * (label.x - 60) - 720, label.y + 30])
  assert.equal(zoomed.y - 330, label.y - 300, 'perpendicular offset stays in CSS pixels')
  app.canvas.rect = { left: 100, top: 20, width: 1000, height: 700 }
  emit(app.browser.window, 'resize')
  app.browser.window.devicePixelRatio = 3
  frame = app.render()
  assert.deepEqual([labelNamed(frame, 'g').x, labelNamed(frame, 'g').y], [zoomed.x + 100, zoomed.y + 50])
  assert.equal(app.canvas.width, 3000)
  // Translate both endpoints by one unit at the current 120px scale.
  app.select([1, 2])
  app.pointer('pointerdown', 160, 400)
  app.pointer('pointermove', 280, 280)
  app.pointer('pointerup', 280, 280)
  frame = app.render()
  assert.deepEqual([labelNamed(frame, 'g').x, labelNamed(frame, 'g').y], [zoomed.x + 220, zoomed.y - 70])
})

for (const [source, row, caption] of [
  ['a=Angle((1,0),(0,0),(0,1))', 1, '90°'],
  ['d=Distance((0,0),(4,0))', 1, '4.00'],
  ['s=Slider(0,5,1)', 1, 's=0'],
  ['r=Region((0,0),(4,0),(0,3))', 1, 'r'],
]) {
  test(`selected ${caption} captions support label gestures`, t => {
    const app = setup(t, source)
    app.open(row)
    app.set('label-visible', true)
    const before = labelNamed(app.render(), caption)
    assert.ok(before)
    const from = grab(before)
    app.gesture(from, shift(from, 60, 50))
    const moved = labelNamed(app.render(), caption)
    assert.deepEqual([moved.x, moved.y], [before.x + 60, before.y + 50])
    assertEditorSource(app.input, source)
    app.undo()
    assert.deepEqual(labelNamed(app.render(), caption), before)
  })
}

test('polygon labels and aliases have independent placements', t => {
  const source = 'A=(0,0)\nB=(4,0)\nC=(0,3)\na,b,c,p=Polygon(A,B,C)\nQ=A'
  const app = setup(t, source)
  app.open(4)
  app.set('label-visible', true)
  const before = app.render(), from = grab(labelNamed(before, 'a'))
  app.gesture(from, shift(from, 40, 50))
  const moved = app.render()
  assert.notDeepEqual(labelNamed(moved, 'a'), labelNamed(before, 'a'))
  for (const name of ['b', 'c', 'p', 'A', 'Q']) assert.deepEqual(labelNamed(moved, name), labelNamed(before, name))
  assertEditorSource(app.input, source)
})

test('circle labels drag around the curve and retain their new attachment through deformation and saving', t => {
  const entries = new Map(), storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'c=Circle((0,0),2)'
  const app = setup(t, source, storage)
  app.open(1)
  app.set('label-visible', true)
  const before = labelNamed(app.render(), 'c'), from = grab(before)
  const target = shift(from, 260 - before.x, 405 - before.y)
  app.gesture(from, target, 'pointercancel')
  assert.deepEqual(labelNamed(app.render(), 'c'), before)
  app.gesture(from, target)
  const moved = labelNamed(app.render(), 'c')
  assert.ok(Math.hypot(moved.x - 260, moved.y - 405) < 1e-9)
  assertEditorSource(app.input, source)
  app.edit('c=Circle((1,0),3)')
  const changed = labelNamed(app.render(), 'c')
  // The new attachment is in the (-4/5, 3/5) screen direction from the center.
  assert.ok(Math.abs(changed.x - moved.x - (60 - 60 * 4 / 5)) < 1e-9)
  assert.ok(Math.abs(changed.y - moved.y - 60 * 3 / 5) < 1e-9)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = setup(t, '', storage)
  assert.deepEqual(labelNamed(restored.render(), 'c'), changed)
  restored.undo()
  assert.deepEqual(labelNamed(restored.render(), 'c'), moved)
  restored.undo()
  assert.deepEqual(labelNamed(restored.render(), 'c'), before)
  restored.dispose()
})

test('ellipse labels are limited to 120 CSS pixels along the nearest-point normal', t => {
  const app = setup(t, 'e=Graph("x^2/9+y^2/2.25=1")')
  app.open(1)
  app.set('label-visible', true)
  const before = labelNamed(app.render(), 'e'), from = grab(before)
  const foot = [400 - 180 / Math.SQRT2, 300 + 90 / Math.SQRT2]
  const normal = [-1 / Math.sqrt(5), 2 / Math.sqrt(5)]
  const target = shift(foot, 160 * normal[0], 160 * normal[1])
  app.gesture(from, shift(from, target[0] - before.x, target[1] - before.y))
  const moved = labelNamed(app.render(), 'e')
  const expected = shift(foot, 120 * normal[0], 120 * normal[1])
  assert.ok(Math.hypot(moved.x - expected[0], moved.y - expected[1]) < 1e-8)
})

test('arc labels attach to an endpoint when dragged beyond the visible sweep', t => {
  const app = setup(t, 'a=Arc((2,0),(6/5,8/5),(0,2))')
  app.open(1)
  app.set('label-visible', true)
  const before = labelNamed(app.render(), 'a'), from = grab(before)
  app.gesture(from, shift(from, 220 - before.x, 180 - before.y))
  const moved = labelNamed(app.render(), 'a')
  assert.ok(Math.hypot(moved.x - 280, moved.y - 180) < 1e-8)
})

test('dragging a reused point label captures an attachment on its new curve', t => {
  const app = setup(t, 'A=(0,0)')
  app.open(1)
  app.set('label-visible', true)
  let from = grab(labelNamed(app.render(), 'A'))
  app.gesture(from, shift(from, -80, -60))
  app.edit('A=Graph("y=0")')
  app.select([1])
  from = grab(labelNamed(app.render(), 'A'))
  app.gesture(from, shift(from, -40, -20))
  const before = labelNamed(app.render(), 'A')
  app.gesture([100, 500], [40, 530])
  const after = labelNamed(app.render(), 'A')
  assert.deepEqual([after.x, after.y], [before.x - 60, before.y + 30])
})

test('line label modes default to the screen edge, capture their current parameter, and reset through attributes', t => {
  const app = setup(t, 'g=Graph("y=0")')
  app.open(1)
  assert.equal(app.field('line-label-position').value, 'screen')
  app.set('label-visible', true)
  const before = labelNamed(app.render(), 'g')
  app.gesture([100, 500], [40, 530])
  const panned = labelNamed(app.render(), 'g')
  assert.deepEqual([panned.x, panned.y], [before.x, before.y + 30])
  app.open(1)
  app.set('line-label-position', 'parameter')
  assert.deepEqual(labelNamed(app.render(), 'g'), panned, 'switching captures the current attachment without a jump')
  app.gesture([100, 500], [40, 530])
  const fixed = labelNamed(app.render(), 'g')
  assert.deepEqual([fixed.x, fixed.y], [panned.x - 60, panned.y + 30])
  app.open(1)
  app.set('line-label-position', 'screen')
  const edge = labelNamed(app.render(), 'g')
  assert.deepEqual([edge.x, edge.y], [before.x, before.y + 60])
  app.undo()
  assert.deepEqual(labelNamed(app.render(), 'g'), fixed)
  app.undo(true)
  assert.deepEqual(labelNamed(app.render(), 'g'), edge)
})

test('batch line label positioning captures each attachment and restores together through undo and saving', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const app = setup(t, 'g=Graph("y=0")\nh=Graph("x=0")', storage)
  app.select([1, 2])
  app.open(1)
  app.set('label-visible', true)
  const before = app.render()
  app.set('line-label-position', 'parameter')
  assert.deepEqual(app.render(), before, 'each line captures its own attachment without jumping')
  app.gesture([100, 500], [40, 530])
  const moved = app.render()
  for (const name of ['g', 'h']) {
    const initial = labelNamed(before, name), fixed = labelNamed(moved, name)
    assert.ok(Math.abs(fixed.x - initial.x + 60) < 1e-9)
    assert.ok(Math.abs(fixed.y - initial.y - 30) < 1e-9)
  }
  app.open(1)
  app.set('line-label-position', 'screen')
  const screen = app.render()
  app.undo()
  assert.deepEqual(app.render(), moved)
  for (const row of [1, 2]) {
    app.select([row])
    app.open(row)
    assert.equal(app.field('line-label-position').value, 'parameter')
  }
  app.undo(true)
  assert.deepEqual(app.render(), screen)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = setup(t, '', storage)
  assert.deepEqual(restored.render(), screen)
  restored.undo()
  assert.deepEqual(restored.render(), moved)
  restored.dispose()
})

for (const equation of ['y=0', 'x=0', 'y=x']) {
  test(`line labels drag freely along ${equation} within 120 CSS pixels of the line`, t => {
    const app = setup(t, `g=Graph("${equation}")`)
    app.open(1)
    app.set('label-visible', true)
    const before = labelNamed(app.render(), 'g')
    const target = equation === 'y=0' ? [before.x - 500, 600] :
      equation === 'x=0' ? [700, before.y + 400] : [200, 100]
    const from = grab(before)
    app.gesture(from, shift(from, target[0] - before.x, target[1] - before.y))
    const moved = labelNamed(app.render(), 'g')
    assert.ok(moved)
    const distance = equation === 'y=0' ? Math.abs(moved.y - 300) : equation === 'x=0' ? Math.abs(moved.x - 400) :
      Math.abs(moved.x + moved.y - 700) / Math.SQRT2
    assert.ok(Math.abs(distance - 120) < 1e-8)
    if (equation === 'y=0') assert.equal(moved.x, target[0])
    if (equation === 'x=0') assert.equal(moved.y, target[1])
    app.open(1)
    assert.equal(app.field('line-label-position').value, 'parameter')
    app.undo()
    assert.deepEqual(labelNamed(app.render(), 'g'), before)
    app.open(1)
    assert.equal(app.field('line-label-position').value, 'screen')
    app.undo(true)
    assert.deepEqual(labelNamed(app.render(), 'g'), moved)
  })
}

test('line label drags cancel both placement and mode; saved placements and modes restore', t => {
  const entries = new Map(), storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const app = setup(t, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)', storage)
  app.open(3)
  app.set('label-visible', true)
  const before = labelNamed(app.render(), 'g'), from = grab(before)
  for (const finish of ['pointercancel', 'lostpointercapture']) {
    app.gesture(from, shift(from, -500, -60), finish)
    assert.deepEqual(labelNamed(app.render(), 'g'), before)
    app.open(3)
    assert.equal(app.field('line-label-position').value, 'screen')
  }
  app.gesture(from, shift(from, -500, -60))
  const moved = labelNamed(app.render(), 'g')
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = setup(t, '', storage)
  assert.deepEqual(labelNamed(restored.render(), 'g'), moved)
  restored.open(3)
  assert.equal(restored.field('line-label-position').value, 'parameter')
  restored.set('line-label-position', 'screen')
  assert.deepEqual(labelNamed(restored.render(), 'g'), before)
  restored.dispose()
})

test('canvas font changes scale dragged label spacing; dragging at larger sizes stays under the pointer', t => {
  const app = setup(t, 'A=(0,0)')
  const initial = labelNamed(app.render(), 'A')
  app.setAppearance({ ...app.getAppearance(), labelSize: 28 })
  const large = labelNamed(app.render(), 'A')
  assert.equal(large.x - 400, 2 * (initial.x - 400))
  assert.equal(large.y - 300, 2 * (initial.y - 300))
  app.select([1])
  const from = grab(large)
  app.gesture(from, shift(from, -30, 20))
  const dragged = labelNamed(app.render(), 'A')
  assert.deepEqual(dragged, { ...large, x: large.x - 30, y: large.y + 20 })
  app.setAppearance({ ...app.getAppearance(), labelSize: 14 })
  const small = labelNamed(app.render(), 'A')
  assert.equal(small.x - 400, (dragged.x - 400) / 2)
  assert.equal(small.y - 300, (dragged.y - 300) / 2)
  app.undo()
  assert.deepEqual(labelNamed(app.render(), 'A'), dragged)
  app.undo()
  assert.deepEqual(labelNamed(app.render(), 'A'), large)
})
