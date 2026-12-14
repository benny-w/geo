/* Tests whole-shape and selected-group gestures through canvas picking and history. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp, attributeApp } from './helpers/app-fixture.mjs'

const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
  row.classList.contains('is-selected') ? [index + 1] : [])
function select(app, rows) {
  rows.forEach((row, index) => emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 }))
}
function gesture(app, from, to, finish = 'pointerup') {
  app.pointer('pointerdown', ...from)
  app.pointer('pointermove', ...to)
  app.pointer(finish, ...to)
}

test('dragging coincident points moves the selected point and preserves its selection', t => {
  const source = 'P=(0,0)\nQ=(0,0)'
  const app = pointApp(t, source)
  select(app, [1])
  gesture(app, [500, 320], [560, 320], 'pointercancel')
  assertEditorSource(app.input, source)
  app.drag(500, 560)
  assertEditorSource(app.input, 'P=(1,0)\nQ=(0,0)')
  assert.deepEqual(selected(app), [1])
  app.undo()
  assertEditorSource(app.input, source)

  app.pointer('pointerdown', 500)
  app.pointer('pointerup', 500)
  assert.deepEqual(selected(app), [2], 'ordinary clicks still use the paint order')
})

// Implement picking for the straight paths in these tests; rendering tests cover path construction.
function shapeApp(t, source) {
  const app = attributeApp(t, source)
  const ctx = app.canvas.getContext()
  let vertices = [], circle
  const arc = ctx.arc
  ctx.beginPath = () => { vertices = []; circle = undefined }
  ctx.arc = (...args) => { circle = args; arc(...args) }
  ctx.moveTo = ctx.lineTo = (x, y) => vertices.push([x, y])
  ctx.isPointInPath = (x, y, rule) => {
    if (!rule) return !!circle && Math.hypot(x - circle[0], y - circle[1]) <= circle[2]
    let inside = false
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const [a, b] = vertices[i], [c, d] = vertices[j]
      if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside
    }
    return inside
  }
  ctx.isPointInStroke = (x, y) => vertices.slice(1).some(([bx, by], i) => {
    const [ax, ay] = vertices[i], dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= ctx.lineWidth / 2
  })
  return app
}

for (const kind of ['Line', 'Segment', 'Ray']) {
  test(`dragging a ${kind} alias moves its defining points and dependent geometry without panning`, t => {
    const source = `A=(0,0)\nB=(4,0)\ng=${kind}(A,B)\nh=g\nM=Midpoint(A,B)\nP=(0,2)`
    const app = shapeApp(t, source)
    select(app, [4])
    // Grab off the centerline: the whole object keeps the initial grab offset.
    gesture(app, [560, 324], [620, 264])
    assertEditorSource(app.input, source.replace('A=(0,0)', 'A=(1,1)').replace('B=(4,0)', 'B=(5,1)'))
    assert.deepEqual(app.dots(), [[460, 240], [700, 240], [580, 240], [400, 180]])
    assert.deepEqual(selected(app), [4])
    app.undo()
    assertEditorSource(app.input, source)
    assert.deepEqual(app.dots(), [[400, 300], [640, 300], [520, 300], [400, 180]])
    app.undo(true)
    assert.deepEqual(app.dots(), [[460, 240], [700, 240], [580, 240], [400, 180]])
  })
}

for (const from of [[560, 260], [560, 320]]) {
  test(`dragging a polygon by its ${from[1] === 260 ? 'interior' : 'edge'} translates all vertices once`, t => {
    const source = 'A=(0,0)\nB=(4,0)\nC=(4,3)\nD=(0,3)\na,b,c,d,p=Polygon(A,B,C,D)'
    const app = shapeApp(t, source)
    app.open(5)
    emit(app.field('color-boundary'), 'click')
    gesture(app, from, [from[0] + 60, from[1] - 60])
    assert.deepEqual(app.dots(), [[460, 240], [700, 240], [700, 60], [460, 60]])
    assert.deepEqual(selected(app), [5])
    assert.equal(app.input.value.split('\n')[4], source.split('\n')[4])
    app.undo()
    assertEditorSource(app.input, source)
    app.undo(true)
    assert.deepEqual(app.dots(), [[460, 240], [700, 240], [700, 60], [460, 60]])
  })
}

test('selected polygons include every vertex, shared vertices, and aliases even when a hidden vertex is unselected', t => {
  const source = 'A=(0,0)\nB=(4,0)\nC=(0,3)\nQ=A\np=Polygon(A,B,C)\ng=Line(A,B)\nF=(1+1,4)'
  const app = shapeApp(t, source)
  emit(app.elements['.editor-visibility-lines'].children[2].children[0], 'click')
  select(app, [1, 4, 5, 6, 7])
  // B is not selected itself, but is a handle for both selected constructions.
  gesture(app, [740, 320], [800, 260])
  assertEditorSource(app.input, source.replace('A=(0,0)', 'A=(1,1)').replace('B=(4,0)', 'B=(5,1)').replace('C=(0,3)', 'C=(1,4)'))
  assert.deepEqual(selected(app), [1, 4, 5, 6, 7])
  assert.deepEqual(app.dots(), [[460, 240], [700, 240], [460, 240], [520, 60]])
  assert.equal(app.elements['.editor-visibility-lines'].children[2].children[0].attributes['aria-pressed'], 'false')
  app.undo()
  assertEditorSource(app.input, source)
  assert.equal(app.elements['.editor-visibility-lines'].children[2].children[0].attributes['aria-pressed'], 'false')
})

test('grabbing an unrelated point replaces the selected group while aliases preserve it', t => {
  const source = 'A=(0,0)\nB=(2,0)\nC=(4,0)\nQ=A'
  const app = pointApp(t, source)
  select(app, [1, 2])
  app.drag(500, 560, 380) // Q is an alias of selected A.
  assert.deepEqual(selected(app), [1, 2])
  assertEditorSource(app.input, 'A=(1,-1)\nB=(3,-1)\nC=(4,0)\nQ=A')
  app.drag(740, 800)
  assert.deepEqual(selected(app), [3])
  assertEditorSource(app.input, 'A=(1,-1)\nB=(3,-1)\nC=(5,0)\nQ=A')
})

for (const finish of ['pointercancel', 'lostpointercapture', 'edit', 'undo', 'dispose']) {
  test(`a mixed stored/literal group rolls back together on ${finish}`, t => {
    const source = 'A=Point()\nB=(2,0)\ng=Line(A,B)'
    const app = shapeApp(t, source)
    app.edit(`${source}\nn=2`)
    select(app, [1, 2, 3])
    app.pointer('pointerdown', 560)
    // Wheel events are suppressed even before the drag crosses its threshold.
    emit(app.canvas, 'wheel', { clientX: 560, clientY: 320, deltaY: -1000, deltaMode: 0 })
    app.pointer('pointermove', 620, 260)
    assert.deepEqual(app.dots(), [[460, 240], [580, 240]])
    if (finish === 'edit') app.edit(`${source}\nn=2\nk=3`)
    else if (finish === 'undo') app.undo()
    else if (finish === 'dispose') app.dispose()
    else app.pointer(finish, 620, 260)
    assert.deepEqual(app.dots(), finish === 'dispose' ? [] : [[400, 300], [520, 300]])
    assert.equal(app.captured.size, 0)
    if (finish === 'undo') {
      assertEditorSource(app.input, source)
      app.undo(true)
      assertEditorSource(app.input, `${source}\nn=2`)
    } else if (finish !== 'edit') assertEditorSource(app.input, `${source}\nn=2`)
  })
}

test('completed groups retain stored Point positions in one undo step and later text edits', t => {
  const source = 'A=Point()\nB=(2,0)\ng=Line(A,B)'
  const app = shapeApp(t, source)
  select(app, [1, 3])
  app.pointer('pointerdown', 560)
  app.pointer('pointermove', 620, 260)
  app.pointer('pointermove', 680, 200)
  app.pointer('pointerup', 680, 200)
  assertEditorSource(app.input, source.replace('B=(2,0)', 'B=(4,2)'))
  assert.deepEqual(app.dots(), [[520, 180], [640, 180]])
  app.undo()
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), [[400, 300], [520, 300]])
  app.undo(true)
  assert.deepEqual(app.dots(), [[520, 180], [640, 180]])
  app.edit(`${app.input.value}\nn=7`)
  assert.deepEqual(app.dots(), [[520, 180], [640, 180]])
})

test('fixed-anchor lines still pan, fixed points stay fixed, and point picking takes priority over movable curves', t => {
  const app = shapeApp(t, 'A=(0,0)\nB=(2+2,0)\ng=Line(A,B)\nC=(4,2)\nh=Line(A,C)\nF=(1+1,1)')
  app.drag(560, 620)
  assert.deepEqual(app.dots(), [[460, 300], [700, 300], [700, 180], [580, 240]])
  gesture(app, [680, 260], [740, 200]) // Fixed F lies on movable h.
  assert.deepEqual(app.dots(), [[460, 300], [700, 300], [700, 180], [580, 240]])
  app.drag(560, 620)
  assert.equal(app.input.value.split('\n')[0], 'A=(1,0)', 'an unselected endpoint reshapes its line normally')
  assert.equal(app.input.value.split('\n')[3], 'C=(4,2)')
})

test('group translation uses world deltas after pan, pointer-centered zoom, canvas resize, and DPR scaling', t => {
  const app = shapeApp(t, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)')
  // Pan on empty space and zoom about the original origin.
  gesture(app, [800, 500], [860, 500])
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -Math.log(2) / 0.001, deltaMode: 0 })
  app.canvas.rect = { left: 40, top: 45, width: 1000, height: 500 }
  emit(app.browser.window, 'resize')
  select(app, [1, 2, 3])
  // Origin is now (660,295), with 120 CSS pixels per world unit.
  gesture(app, [720, 295], [840, 175])
  assertEditorSource(app.input, 'A=(1,1)\nB=(3,1)\ng=Line(A,B)')
  assert.deepEqual(app.dots(), [[740, 130], [980, 130]])
  assert.equal(app.canvas.width, 2000)
})

test('the line in the reported triangle construction swallows clicks before its polygon interior', t => {
  const source = 'A = (-2.555,3.36)\nB = (-3.539,-2.206)\nC = (3.557,-2.328)\nc, a, b, t = Polygon(A, B, C)\nD = Point(c)\nE = Point(b)\nd = Line(D, E)'
  const app = shapeApp(t, source)
  app.open(4)
  emit(app.field('color-boundary'), 'click')
  const dots = app.dots()
  const average = weights => [0, 1].map(axis => weights.reduce((sum, weight, index) => sum + weight * dots[index][axis], 0))
  const line = [0, 1].map(axis => (dots[3][axis] + dots[4][axis]) / 2)
  const interior = average([0.1, 0.7, 0.2])
  const click = (screen, modifiers = {}) => {
    for (const type of ['pointerdown', 'pointerup']) emit(app.canvas, type, {
      button: 0, pointerId: 1, clientX: screen[0] + 100, clientY: screen[1] + 20, ...modifiers,
    })
  }
  click(line)
  assert.deepEqual(selected(app), [7])
  click(interior)
  assert.deepEqual(selected(app), [4])
  click(dots[3])
  assert.deepEqual(selected(app), [5], 'D takes priority over its supporting curves and fill')
  click(line, { shiftKey: true })
  assert.deepEqual(selected(app), [5, 7], 'modifier clicks add only the winning object')
  click(line, { shiftKey: true })
  assert.deepEqual(selected(app), [5], 'modifier clicks toggle only the winning object')
  emit(app.elements['.editor-visibility-lines'].children[6].children[0], 'click')
  click(line)
  assert.deepEqual(selected(app), [4], 'hiding the line reveals the polygon underneath')
  emit(app.elements['.editor-visibility-lines'].children[6].children[0], 'click')
  app.edit(`${source}\nr=Region(A,B,C)`)
  app.open(8)
  emit(app.field('color-boundary'), 'click')
  click(line)
  assert.deepEqual(selected(app), [7], 'the curve wins even when the region was defined later')
  click(interior)
  assert.deepEqual(selected(app), [8], 'the later region wins overlapping interior clicks')
})

test('dragging crossing curves grabs only the later curve and preserves explicit group selections', t => {
  const source = 'A=(-2,0)\nB=(2,0)\nC=(0,-2)\nD=(0,2)\ng=Line(A,B)\nh=Line(C,D)'
  const app = shapeApp(t, source)
  gesture(app, [500, 320], [560, 260])
  assert.deepEqual(selected(app), [6])
  assertEditorSource(app.input, source.replace('C=(0,-2)', 'C=(1,-1)').replace('D=(0,2)', 'D=(1,3)'))
  app.undo()
  select(app, [5, 6])
  gesture(app, [500, 320], [560, 260])
  assert.deepEqual(selected(app), [5, 6])
  assertEditorSource(app.input, 'A=(-1,1)\nB=(3,1)\nC=(1,-1)\nD=(1,3)\ng=Line(A,B)\nh=Line(C,D)')
})
