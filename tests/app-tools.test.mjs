/* Grouped toolbar, construction sequences, previews, numeric input, and history. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp, attributeApp } from './helpers/app-fixture.mjs'
const click = (app, x, y = 0) => {
  app.pointer('pointerdown', 500 + x * 60, 320 - y * 60)
  app.pointer('pointerup', 500 + x * 60, 320 - y * 60)
}
const choose = (app, mode) => emit(app.tools[mode], 'click')
const inputNumber = (app, value) => { app.numberField.value = value; emit(app.numberField, 'input') }

// Model Canvas line picking using the exact paths passed to the test context.
function curvePicking(app) {
  const ctx = app.canvas.getContext('2d')
  let points = [], ellipse
  ctx.beginPath = () => { points = []; ellipse = undefined }
  ctx.moveTo = (x, y) => { points.push([x,y]) }
  ctx.lineTo = (x, y) => { points.push([x,y]) }
  ctx.ellipse = (x, y, rx, ry) => { ellipse = { x,y,rx,ry } }
  ctx.isPointInStroke = (x,y) => {
    if (ellipse) return Math.abs(Math.hypot((x-ellipse.x)/ellipse.rx, (y-ellipse.y)/ellipse.ry)-1) * Math.min(ellipse.rx,ellipse.ry) <= 6
    return points.slice(1).some((end,i) => {
      const start=points[i], dx=end[0]-start[0], dy=end[1]-start[1]
      const t=Math.max(0,Math.min(1,((x-start[0])*dx+(y-start[1])*dy)/(dx*dx+dy*dy)))
      return Math.hypot(x-start[0]-t*dx,y-start[1]-t*dy) <= 6
    })
  }
}

function previews(app) {
  app.calls.length = 0
  app.browser.flush()
  return app.calls.filter(([name,style,width]) => name === 'stroke' && style === '#333333' && width === 1)
}

test('default panels remember tools, close on outside clicks, and support keyboard menus', t => {
  const app = pointApp(t, '')
  assert.equal(app.toolbar.children.filter(child => child.className === 'tool-panel').length, 10)
  emit(app.toggles[1], 'click')
  assert.equal(app.menus[1].hidden, false)
  emit(app.choices[1][1], 'keydown', { key: 'ArrowDown' })
  assert.equal(app.choices[1][2].focused, true)
  emit(app.tools.segment, 'click')
  assert.equal(app.menus[1].hidden, true)
  assert.equal(app.tools.line.dataset.mode, 'segment')
  assert.equal(app.tools.line.attributes['aria-label'], 'Segment')
  choose(app, 'point')
  emit(app.tools.line, 'click')
  click(app, 0)
  click(app, 2)
  assert.match(app.input.value, /Segment\(A, B\)/)
  emit(app.toggles[0], 'click')
  emit(app.input.ownerDocument, 'pointerdown')
  assert.equal(app.menus[0].hidden, true)
  emit(app.toggles[0], 'click')
  emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(app.menus[0].hidden, true)
  app.dispose()
  emit(app.toggles[0], 'click')
  assert.equal(app.menus[0].hidden, true)
})

for (const [mode, points, command] of [
  ['segment', [[0,0],[2,1]], 'Segment'], ['ray', [[0,0],[2,1]], 'Ray'],
  ['center', [[0,0],[2,2]], 'Center'], ['perpendicularBisector', [[0,0],[2,2]], 'PerpendicularBisector'],
  ['angleBisector', [[0,0],[2,0],[2,2]], 'AngleBisector'],
  ['externalAngleBisector', [[0,0],[2,0],[2,2]], 'ExternalAngleBisector'],
  ['circle', [[0,0],[2,1]], 'Circle'], ['circleThree', [[0,0],[2,0],[1,1]], 'Circle'],
  ['angle', [[0,0],[2,0],[2,2]], 'Angle'],
  ['conic', [[2,0],[0,2],[-2,0],[0,-2],[1.2,1.6]], 'Conic'],
  ['ellipse', [[-2,0],[2,0],[0,1]], 'Ellipse'],
  ['hyperbola', [[-2,0],[2,0],[1,0]], 'Hyperbola'],
]) test(`${mode} creates linked source definitions and completes in one undo step`, t => {
  const app = pointApp(t, 'n=7')
  choose(app, mode)
  for (const point of points) click(app, ...point)
  assert.ok(app.input.value.includes(`${command}(`), app.input.value)
  assert.equal(app.errors.textContent, '')
  const completed = app.input.value
  app.undo()
  assertEditorSource(app.input, 'n=7')
  app.undo(true)
  assertEditorSource(app.input, completed)
})

for (const mode of ['parallel', 'perpendicular']) for (const lineFirst of [false,true]) {
  test(`${mode} accepts either selection order and previews after a line selection (${lineFirst})`, t => {
    const app = pointApp(t, 'g=Graph("y=0")\nP=(0,2)')
    curvePicking(app)
    choose(app, mode)
    if (lineFirst) {
      click(app, 2)
      app.pointer('pointermove', 560, 200)
      assert.equal(previews(app).length, 1)
      click(app, 0, 2)
    } else { click(app, 0, 2); click(app, 2) }
    assert.ok(app.input.value.endsWith(`${mode === 'parallel' ? 'ParallelLine' : 'PerpendicularLine'}(P, g)\n`), app.input.value)
    assert.equal(app.errors.textContent, '')
    app.undo()
    assertEditorSource(app.input, 'g=Graph("y=0")\nP=(0,2)')
  })
}

test('center and perpendicular bisector select a segment; conics provide their centers', t => {
  const app = pointApp(t, 's=Segment((0,0),(4,0))\nc=Circle((0,3),1)')
  curvePicking(app)
  choose(app, 'center'); click(app, 2)
  assert.ok(app.input.value.endsWith('A = Center(s)\n'), app.input.value)
  app.undo()
  choose(app, 'center'); click(app, 1,3)
  assert.ok(app.input.value.endsWith('A = Center(c)\n'), app.input.value)
  app.undo()
  choose(app, 'perpendicularBisector'); click(app, 2)
  assert.ok(app.input.value.endsWith('a = PerpendicularBisector(s)\n'), app.input.value)
})

for (const opacity of [undefined, '0']) {
  test(`center selects a hollow regular polygon interior (opacity ${opacity ?? 'default'}) only in construction mode`, t => {
    const source = 'p=RegularPolygon((0,0),(4,0),4)'
    const app = attributeApp(t, source)
    curvePicking(app)
    if (opacity) {
      app.open(1)
      emit(app.field('color-boundary'), 'click')
      app.set('opacity', opacity)
    }
    const selected = () => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
      row.classList.contains('is-selected') ? [index + 1] : [])
    click(app, 1, 1)
    assert.deepEqual(selected(), [], 'Move ignores the interior')
    click(app, 2, 0)
    assert.deepEqual(selected(), [1], 'Move still selects the perimeter')
    choose(app, 'center')
    app.pointer('pointermove', 560, 260)
    app.browser.flush()
    assert.equal(app.classes.has('hovering'), true)
    click(app, 1, 1)
    assertEditorSource(app.input, `${source}\nA = Center(p)`)
    assert.equal(app.errors.textContent, '')
    assert.ok(app.dots().some(([x, y]) => Math.hypot(x - 520, y - 180) < 1e-8))
    app.undo()
    assertEditorSource(app.input, source)
    app.undo(true)
    assertEditorSource(app.input, `${source}\nA = Center(p)`)
    choose(app, 'pointer')
    click(app, 1, 1)
    assert.deepEqual(selected(), [], 'returning to Move restores interior pass-through')
  })
}

test('intersect supports a crossing click and successive objects, displaying every result', t => {
  const source = 'g=Graph("y=0")\nc=Circle((0,0),2)'
  const app = pointApp(t, source)
  curvePicking(app)
  choose(app, 'intersect'); click(app, 2)
  assert.match(app.input.value, /Intersect\(g, c, [12]\)/)
  app.undo()
  choose(app, 'intersect'); click(app, 1); click(app, 0,2)
  assert.match(app.input.value, /A = Intersect\(g, c, 1\)\nB = Intersect\(g, c, 2\)/)
  assert.doesNotMatch(app.input.value, /IntersectList/)
  assert.deepEqual(app.dots().map(([x, y]) => [x, y]).sort((a, b) => a[0] - b[0]), [[280, 300], [520, 300]])
  app.undo()
  assertEditorSource(app.input, source)
})

for (const [mode, clicks, command] of [
  ['tangent', [[0,0],[3,1]], 'Tangent(P, c, 1)'],
  ['tangent', [[3,1],[0,0]], 'Tangent(P, c, 1)'],
  ['polar', [[0,0],[3,1]], 'Polar(P, c)'],
  ['foot', [[0,0],[3,-1]], 'Foot(P, g)'],
  ['reflect', [[0,0],[3,-1]], 'Reflect(P, g)'],
  ['angle', [[3,-1],[1,2]], 'Angle(g, h)'],
]) test(`${mode} selects appropriate existing objects (${command}, ${clicks[0]})`, t => {
  const app = pointApp(t, 'P=(0,0)\nc=Circle((3,0),1)\ng=Graph("y=-1")\nh=Graph("x=1")')
  curvePicking(app)
  choose(app, mode)
  for (const point of clicks) click(app,...point)
  assert.ok(app.input.value.includes(command), app.input.value)
  assert.equal(app.errors.textContent,'')
  if (mode === 'tangent') {
    assert.match(app.input.value,/a = Tangent\(P, c, 1\)\nb = Tangent\(P, c, 2\)/)
    assert.doesNotMatch(app.input.value, /TangentList|\[\d\]/)
  }
})

for (const mode of ['circleRadius','segmentLength']) {
  test(`${mode} shows inline numeric input, validates, and groups its source and endpoint state in history`, t => {
    const app = pointApp(t, '')
    choose(app, mode); click(app, 1,1)
    assert.equal(app.numberInput.hidden,false)
    assert.equal(app.numberField.focused,true)
    assert.equal(app.commandDialog.hidden,false)
    assert.equal(app.numberInput.style.left,undefined)
    for (const invalid of ['', '-2', 'NaN', 'Infinity', '1e999', ...(mode === 'segmentLength' ? ['0'] : [])]) {
      inputNumber(app,invalid); emit(app.numberForm,'submit')
      assert.equal(app.numberInput.hidden,false)
      assert.ok(app.numberError.textContent)
    }
    inputNumber(app,'2')
    if (mode === 'circleRadius') assert.equal(previews(app).length,1)
    emit(app.numberForm,'submit')
    assert.equal(app.numberInput.hidden,true)
    assert.equal(app.errors.textContent,'')
    const completed=app.input.value, dots=app.dots()
    if (mode === 'segmentLength') {
      assert.match(completed,/B = Point\(Circle\(A, 2\)\)\na = Segment\(A, B\)/)
      assert.deepEqual(dots,[[460,240],[580,240]])
    } else assert.match(completed,/Circle\(A, 2\)/)
    app.undo(); assertEditorSource(app.input,'')
    app.undo(true); assertEditorSource(app.input,completed); assert.deepEqual(app.dots(),dots)
  })

  test(`${mode} cancels cleanly on Escape, tool changes, and disposal`, t => {
    const app=pointApp(t,'n=7')
    choose(app,mode); click(app,1,1)
    emit(app.numberInput,'keydown',{key:'Escape'})
    assert.equal(app.numberInput.hidden,true)
    assertEditorSource(app.input,'n=7')
    click(app,1,1); choose(app,'pointer')
    assert.equal(app.numberInput.hidden,true)
    assertEditorSource(app.input,'n=7')
    choose(app,mode); click(app,1,1); app.dispose()
    assert.equal(app.numberInput.hidden,true)
    assertEditorSource(app.input,'n=7')
    assert.equal(app.browser.frames.size,0)
  })
}

test('circle previews follow the mouse after selecting a center or two circumference points', t => {
  const app=pointApp(t,'A=(0,0)\nB=(2,0)')
  choose(app,'circle'); click(app,0)
  app.pointer('pointermove',620,200)
  assert.equal(previews(app).length,1)
  choose(app,'circleThree'); click(app,0); click(app,2)
  app.pointer('pointermove',560,260)
  assert.equal(previews(app).length,1)
  emit(app.input.ownerDocument,'keydown',{key:'Escape'})
  app.pointer('pointermove',560,260)
  assert.equal(previews(app).length,0)
})

test('two conics produce all common tangents and a line/conic selection produces its pole', t => {
  const source='c=Circle((0,0),1)\nd=Circle((4,0),1)\ng=Graph("x=2")'
  const app=pointApp(t,source)
  curvePicking(app)
  choose(app,'tangent'); click(app,0,1); click(app,4,1)
  assert.equal((app.input.value.match(/Tangent\(c, d, [1-4]\)/g) ?? []).length,4)
  assert.doesNotMatch(app.input.value, /TangentList|\[\d\]/)
  assert.equal(app.errors.textContent,'')
  app.undo()
  choose(app,'polar'); click(app,2,2); click(app,0,1)
  assert.ok(app.input.value.endsWith('Polar(g, c)\n'))
  assert.equal(app.errors.textContent,'')
})

test('numeric text editing keeps selection shortcuts and a zero-radius circle is valid', t => {
  const app=pointApp(t,'A=(0,0)')
  choose(app,'circleRadius'); click(app,0)
  emit(app.input.ownerDocument,'keydown',{key:'a',ctrlKey:true})
  assert.equal(app.numberInput.hidden,false)
  inputNumber(app,'0'); emit(app.numberForm,'submit')
  assert.ok(app.input.value.endsWith('Circle(A, 0)\n'))
  assert.equal(app.errors.textContent,'')
})


test('a bounded display extent preserves the original line type for center selection', t => {
  const source='A=(0,0)\nB=(4,0)\ng=Line(A,B)'
  const app=attributeApp(t,source)
  curvePicking(app)
  app.open(3)
  app.set('extent-mode','points')
  app.set('extent-from','A')
  app.set('extent-to','B')
  choose(app,'center'); click(app,2)
  assert.ok(!app.input.value.includes('Center(g)'))
  assert.ok(app.input.value.endsWith('C = Point(g)\n'),app.input.value)
  emit(app.input.ownerDocument,'keydown',{key:'Escape'})
  assertEditorSource(app.input,source)
})


test('the conics panel defaults to five-point conic and remembers focal tools; parabola takes a focus then directrix', t => {
  const app=pointApp(t,'g=Graph("y=-1")')
  curvePicking(app)
  assert.equal(app.choices[6].length,4)
  assert.equal(app.choices[6][0].attributes['data-choice'],'conic')
  emit(app.toggles[6],'click')
  assert.equal(app.menus[6].hidden,false)
  choose(app,'parabola')
  assert.equal(app.tools.conic.dataset.mode,'parabola')
  click(app,0,1)
  click(app,2,-1)
  assert.ok(app.input.value.endsWith('a = Parabola(A, g)\n'),app.input.value)
  assert.equal(app.errors.textContent,'')
  const completed=app.input.value
  app.undo()
  assertEditorSource(app.input,'g=Graph("y=-1")')
  app.undo(true)
  assertEditorSource(app.input,completed)
  choose(app,'point')
  emit(app.tools.conic,'click')
  assert.equal(app.tools.conic.dataset.mode,'parabola')
  assert.equal(app.tools.conic.attributes['aria-pressed'],'true')
})

for (const [mode,source,inputs,firstTarget,secondTarget] of [
  ['conic','A=(2,0)\nB=(-2,0)\nC=(0,2)\nD=(0,-2)',[[2,0],[-2,0],[0,2],[0,-2]],[1.2,1.6],[2,2]],
  ['ellipse','F=(-3,0)\nG=(3,0)',[[-3,0],[3,0]],[0,2],[1,3]],
  ['hyperbola','F=(-3,0)\nG=(3,0)',[[-3,0],[3,0]],[1,0],[2,1]],
  ['perpendicularBisector','A=(1,1)',[[1,1]],[3,1],[1,3]],
]) test(`${mode} previews follow the pointer and clear on leave, cancellation, and completion`, t => {
  const app=pointApp(t,source)
  choose(app,mode)
  for (const point of inputs) click(app,...point)
  const hover=point=>app.pointer('pointermove',500+point[0]*60,320-point[1]*60)
  hover(firstTarget)
  assert.ok(previews(app).length>0)
  const firstPath=app.calls.filter(([name])=>['ellipse','moveTo','lineTo'].includes(name))
  hover(secondTarget)
  assert.ok(previews(app).length>0)
  const secondPath=app.calls.filter(([name])=>['ellipse','moveTo','lineTo'].includes(name))
  assert.notDeepEqual(secondPath,firstPath)
  assertEditorSource(app.input,source)
  app.pointer('pointerleave',0,0)
  assert.equal(previews(app).length,0)
  hover(firstTarget)
  assert.ok(previews(app).length>0)
  emit(app.input.ownerDocument,'keydown',{key:'Escape'})
  assert.equal(previews(app).length,0)
  assertEditorSource(app.input,source)
  for (const point of inputs) click(app,...point)
  click(app,...firstTarget)
  hover(secondTarget)
  assert.equal(previews(app).length,0)
  assert.equal(app.errors.textContent,'')
  app.undo()
  assertEditorSource(app.input,source)
})

for (const [points,expression,result] of [
  [[[0,0],[3,4]],'Distance(A, B)','5'],
  [[[0,0],[2,-1]],'Distance(A, g)','1'],
  [[[2,-1],[0,0]],'Distance(A, g)','1'],
  [[[2,-1],[2,2]],'Distance(g, h)','3'],
  [[[0,0],[6,1]],'Distance(A, c)','5'],
  [[[6,1],[0,0]],'Distance(A, c)','5'],
  [[[0,0],[4.5,-2]],'Distance(A, s)','4.47'],
]) test(`Distance tool creates a linked numeric result (${expression}, ${points[0]})`, t => {
  const source='A=(0,0)\nB=(3,4)\ng=Graph("y=-1")\nh=Graph("y=2")\nc=Circle((6,0),1)\ns=Segment((4,-2),(5,-2))'
  const app=pointApp(t,source)
  curvePicking(app)
  assert.equal(app.choices[7].length,2)
  assert.equal(app.choices[7][0].attributes['data-choice'],'angle')
  choose(app,'distance')
  for (const point of points) click(app,...point)
  assert.ok(app.input.value.endsWith(`${expression}\n`),app.input.value)
  assert.equal(app.elements['.editor-result-lines'].children.at(-2).textContent,`≈ ${result}`)
  assert.equal(app.errors.textContent,'')
  const completed=app.input.value
  app.undo(); assertEditorSource(app.input,source)
  app.undo(true); assertEditorSource(app.input,completed)
})
