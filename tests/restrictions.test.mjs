/* Restrictions update original definitions, track solutions, and share ordinary drag/history state. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { restrictionSearch } = await import(moduleUrl('src/geometry/restriction-search.ts'))
const { pointOnCurve } = await import(moduleUrl('src/geometry/parameterization.ts'))

function near(actual, expected, tolerance = 1e-6) {
  assert.ok(actual && Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}
function position(document, name = 'P') {
  assert.deepEqual(document.result.errors, [])
  return document.result.variables.get(name).point
}
function move(document, row, x, y) {
  assert.ok(document.beginPointMove(row)?.move({ x, y }))
}

test('restrictions update the original point, aliases, measurements, and geometry on both sides of the row', () => {
  const source = 'P=Point(Circle((0,0),1))\nQ=P\nD=Distance(Q,(2,0))\nR=Q\nRestrict(Q,D==2)\nS=P+(0,2)'
  const document = createDocument(source)
  assert.ok(Math.abs(position(document).x - 0.25) < 1e-6)
  assert.equal(document.result.variables.get('D').value.toFixed(7), '2.0000000')
  for (const row of [1, 2, 4]) assert.equal(document.result.editablePoints.get(row), 1)
  move(document, 4, 0, 4)
  near(position(document), { x: 0.25, y: Math.sqrt(15) / 4 })
  assert.equal(document.result.variables.get('R'), document.result.variables.get('P'))
  near(position(document, 'S'), { x: 0.25, y: 2 + Math.sqrt(15) / 4 })
  assert.equal(document.source, source)
})

test('multiple isolated solutions remain reachable and equal-distance drags keep the current branch', () => {
  const document = createDocument('P=Point(Circle((0,0),1))\nRestrict(P,P.x*P.y==0)')
  for (const [x, y, expected] of [[8, 1, { x: 1, y: 0 }], [1, 8, { x: 0, y: 1 }],
    [-8, 1, { x: -1, y: 0 }], [1, -8, { x: 0, y: -1 }]]) {
    move(document, 1, x, y)
    near(position(document), expected)
    move(document, 1, 0, 0)
    near(position(document), expected)
  }
})

test('conditions can use dependent definitions below Restrict and quoted expressions', () => {
  for (const condition of ['IsCollinear(I,(0,0),(0,1))', '"IsCollinear(I,(0,0),(0,1))"', 'flag']) {
    const document = createDocument(`A=(-2,0)\nB=(2,0)\nP=Point(Circle((0,0),3))\nRestrict(P,${condition})\nI=Incenter(A,B,P)\nflag=IsCollinear(I,(0,0),(0,1))`)
    move(document, 3, 0, 8)
    near(position(document), { x: 0, y: 3 })
    near(position(document, 'I'), { x: 0, y: 6 / (2 + Math.sqrt(13)) })
    assert.ok(document.result.dependencyGraph.references.get(4).has(condition === 'flag' ? 'flag' : 'I'))
  }
})

test('inclusive inequalities move continuously inside valid intervals and clamp to their boundaries', () => {
  const document = createDocument('P=Point(Circle((0,0),1))\nRestrict(P,P.x<0)')
  move(document, 1, -3, 4)
  near(position(document), { x: -0.6, y: 0.8 })
  move(document, 1, 4, 3)
  near(position(document), { x: 0, y: 1 })
  move(document, 1, 4, -3)
  near(position(document), { x: 0, y: -1 })
  const isolated = createDocument('P=Point(Line((0,0),(1,0)))\nRestrict(P,(P.x-0.123)^2<=0)')
  near(position(isolated), { x: 0.123, y: 0 })
})

test('&& jointly restricts curve points with quoted, named, and dependent conditions', () => {
  for (const condition of ['P.x>=0 && d>=0', '"P.x>=0 && d>=0"', 'flag']) {
    const source = `P=Point(Circle((0,0),1))\nRestrict(P,${condition})\nd=P.y\nflag=P.x>=0 && d>=0`
    const document = createDocument(source)
    move(document, 1, -4, 3)
    near(position(document), { x: 0, y: 1 })
    move(document, 1, 3, -4)
    near(position(document), { x: 1, y: 0 })
    assert.equal(document.source, source)
    assert.ok(document.result.dependencyGraph.references.get(2).has(condition === 'flag' ? 'flag' : 'd'))
  }
})

test('touching roots, segment endpoints, unbounded lines, and both degenerate components are searched', () => {
  for (const [curve, condition, target, expected] of [
    ['Line((0,0),(1,0))', '(P.x-2.123)^2==0', { x: -5, y: 8 }, { x: 2.123, y: 0 }],
    ['Segment((0,0),(1,0))', 'P.x==1', { x: 4, y: 2 }, { x: 1, y: 0 }],
    ['Ray((0,0),(1,0))', 'P.x==10000', { x: -2, y: 1 }, { x: 10000, y: 0 }],
    ['Graph("x^2=4")', 'P.y==3', { x: -5, y: 3 }, { x: -2, y: 3 }],
    ['Graph("xy=0")', 'P.x+P.y==3', { x: 0, y: 4 }, { x: 0, y: 3 }],
    ['Graph("x^2-y^2=1")', 'P.y==0', { x: -4, y: 0 }, { x: -1, y: 0 }],
  ]) {
    const document = createDocument(`P=Point(${curve})\nRestrict(P,${condition})`)
    move(document, 1, target.x, target.y)
    near(position(document), expected)
  }
})

test('IsCyclic, IsOn, and IsConcurrent solve moving-point geometry rather than frozen boolean values', () => {
  for (const condition of [
    'IsCyclic((1,0),(0,1),(-1,0),P)',
    'IsOn(P,Circle((0,0),1))',
    'IsConcurrent(Line(P,(0,0)),Graph("x=1"),Graph("y=1"))',
  ]) {
    const circle = condition.startsWith('IsConcurrent') ? 'Circle((0,0),2)' : 'Line((0,0),(0,1))'
    const document = createDocument(`P=Point(${circle})\nRestrict(P,${condition})`)
    move(document, 1, 0, -4)
    near(position(document), condition.startsWith('IsConcurrent') ? { x: -Math.SQRT2, y: -Math.SQRT2 } : { x: 0, y: -1 })
  }
})

test('disappearing solutions produce local errors and recover without losing saved point state', () => {
  const document = createDocument('A=(0,0)\nP=Point(Circle((0,0),1))\nRestrict(P,P.x==A.x)\nQ=P+(0,2)\nZ=(8,9)')
  move(document, 2, 0, 4)
  move(document, 1, 0.5, 0)
  near(position(document), { x: 0.5, y: Math.sqrt(3) / 2 })
  const previous = document.snapshot().named.get('P')
  move(document, 1, 2, 0)
  assert.deepEqual(document.result.errors.map(error => error.row), [3, 4])
  assert.equal(document.result.variables.has('P'), false)
  near(document.result.variables.get('Z').point, { x: 8, y: 9 })
  assert.deepEqual(document.snapshot().named.get('P'), previous)
  move(document, 1, 1, 0)
  near(position(document), { x: 1, y: 0 })
  move(document, 1, 0.5, 0)
  assert.ok(Math.abs(position(document).x - 0.5) < 1e-6)
})

test('multiple conditions on one point are simultaneous and different points solve in dependency order', () => {
  const same = createDocument('P=Point(Circle((0,0),1))\nRestrict(P,P.x>=0)\nRestrict(P,P.y==0)')
  move(same, 1, -5, 0)
  near(position(same), { x: 1, y: 0 })
  const document = createDocument('g=Line((0,0),(1,0))\nP=Point(g)\nQ=Point(g)\nRestrict(P,P.x==Q.x+1)\nRestrict(Q,Q.x==2)')
  near(position(document), { x: 3, y: 0 })
  near(position(document, 'Q'), { x: 2, y: 0 })
  const impossible = createDocument('P=Point(Circle((0,0),1))\nRestrict(P,P.x>=0)\nRestrict(P,P.x<=-0.5)')
  assert.deepEqual(impossible.result.errors.map(error => error.row), [2, 3])
})

test('trial positions do not clamp dependent slider inputs before selecting a valid point', () => {
  const document = createDocument('P=Point(Line((0,0),(1,0)))\ns=Slider(P.x,P.x+10,1)\nRestrict(P,s==5)')
  near(position(document), { x: 5, y: 0 })
  move(document, 1, 100, 0)
  near(position(document), { x: 5, y: 0 })
  assert.ok(Math.abs(document.result.variables.get('s').value - 5) < 1e-8)
})

test('restriction validation and ordinary forward errors stay local', () => {
  for (const statement of ['Restrict()', 'Restrict(P)', 'Restrict(P,1)', 'Restrict((0,0),P.x==0)',
    'Restrict(P,"P.x ==")', 'Distance(Restrict(P,P.x==0),(0,0))']) {
    const result = runProgram(`P=Point(Circle((0,0),1))\n${statement}\nZ=(8,9)`)
    assert.deepEqual(result.errors.map(error => error.row), [2], statement)
    near(result.variables.get('Z').point, { x: 8, y: 9 })
  }
  for (const definition of ['P=Center((0,0),(2,4))', 'P=(1+1,2)']) {
    assert.deepEqual(runProgram(`${definition}\nRestrict(P,P.x==0)`).errors.map(error => error.row), [2])
  }
  const cycle = runProgram('P=Point(Graph("y=0"))\nQ=Point(Graph("y=0"))\nRestrict(P,P.x==Q.x)\nRestrict(Q,Q.x==P.x)\nZ=(8,9)')
  assert.deepEqual(cycle.errors, [])
  near(cycle.variables.get('P').point, cycle.variables.get('Q').point)
  assert.deepEqual(runProgram('A=B\nB=(0,0)').errors.map(error => error.row), [1])
  const duplicate = runProgram('P=Point(Circle((0,0),1))\nr=Restrict(P,P.x==0)\nr=Restrict(P,P.y==0)')
  assert.deepEqual(duplicate.errors.map(error => error.row), [2, 3])
  near(duplicate.variables.get('P').point, { x: 1, y: 0 })
  const invalidAlias = runProgram('r=Restrict()\nRestrict(r,1==1)')
  assert.deepEqual(invalidAlias.errors.map(error => error.row), [1, 2])
  assert.match(invalidAlias.errors[1].message, /expects a named editable point/)
})

test('cancel, undo/redo, source edits, and snapshot refresh preserve the chosen restriction branch', () => {
  const source = 'A=(0,0)\nP=Point(Circle(A,2))\nRestrict(P,P.x==A.x)'
  const document = createDocument(source)
  move(document, 2, 0, 8)
  const initial = document.snapshot(), history = createHistory(initial)
  const drag = document.beginPointMove(2)
  drag.move({ x: 0, y: -8 })
  near(position(document), { x: 0, y: -2 })
  drag.cancel()
  assert.deepEqual(document.snapshot(), initial)
  move(document, 1, 3, 4)
  near(position(document), { x: 3, y: 6 })
  history.record(document.snapshot())
  move(document, 2, 3, -8)
  const last = document.snapshot()
  history.record(last)
  document.restore(history.step(-1))
  near(position(document), { x: 3, y: 6 })
  document.restore(history.step(1))
  near(position(document), { x: 3, y: 2 })
  document.updateSource(document.source + '\nn=42')
  near(position(document), { x: 3, y: 2 })
  const restored = createDocument()
  restored.restore(last)
  near(position(restored), { x: 3, y: 2 })
})

test('prepared programs and trial branch evaluations do not mutate caller-owned history or inputs', () => {
  const lines = parseProgram('P=Point(Circle((0,0),2))\nc=Circle((0,0),1)\ng=Line(P,(0,0))\nX=Intersect(g,c,1)\nRestrict(P,X.x==0)')
  const original = evaluateProgram(lines)
  assert.deepEqual(original.errors, [])
  const inputs = new Map(original.pointInputs)
  const previous = structuredClone(original.intersectionHistory)
  const next = evaluateProgram(lines, inputs, original.dependencyGraph, { row: 1, point: { x: 0, y: 4 } }, new Map(), original.intersectionHistory)
  assert.deepEqual(next.errors, [])
  near(next.variables.get('P').point, { x: 0, y: 2 })
  assert.deepEqual(original.intersectionHistory, previous)
  assert.deepEqual(inputs, original.pointInputs)
})

test('retained searches reuse condition results while the pointer chooses among known solutions', () => {
  const curve = runProgram('c=Circle((0,0),1)').variables.get('c')
  const initial = pointOnCurve(curve, { x: 1, y: 0 })
  let calls = 0
  const search = restrictionSearch(curve, point => {
    calls++
    return [{ value: point.x, relation: 'equal' }]
  }, initial)
  search.nearest({ x: 4, y: 3 }, pointOnCurve(curve, initial, { x: 4, y: 3 }))
  const searched = calls
  assert.ok(searched > 100)
  for (let i = 0; i < 100; i++) {
    const target = { x: 4, y: i % 2 ? 3 : -3 }
    const next = search.nearest(target, pointOnCurve(curve, initial, target))
    near(next, { x: 0, y: i % 2 ? 1 : -1 })
  }
  assert.ok(calls - searched < 1000, `${calls - searched} evaluations repeated a full solution search`)
})

test('deleting any restricted point row removes its definition, aliases, and all restrictions together', () => {
  const source = 'P=Point(Circle((0,0),2))\nQ=P\nRestrict(Q,P.y==0)\nRestrict(P,P.x>=0)\nS=Q\nT=P+(0,1)\nZ=Point()\nN=Point(Circle((0,0),3))\nRestrict(N,N.y==0)'
  for (const row of [1, 2, 5]) {
    const document = createDocument(source)
    move(document, 7, 1 / 3, -Math.PI)
    const before = document.snapshot()
    const removed = document.deleteRows(new Set([row]))
    assert.deepEqual(removed, new Set([1, 2, 3, 4, 5]))
    assert.equal(document.source, 'T=P+(0,1)\nZ=Point()\nN=Point(Circle((0,0),3))\nRestrict(N,N.y==0)')
    assert.deepEqual(document.result.errors.map(error => error.row), [1])
    near(document.result.variables.get('Z').point, { x: 1 / 3, y: -Math.PI }, 1e-12)
    assert.deepEqual(document.snapshot().byLine.get(2), before.byLine.get(7))
    assert.ok(document.result.variables.has('N'))
    document.restore(before)
    assert.deepEqual(document.snapshot(), before)
  }
})

test('deleting an unavailable restricted point also removes its aliases and restriction', () => {
  const document = createDocument('P=Point(Circle((0,0),2))\nQ=P\nRestrict(Q,P.x==3)\nR=Q\nZ=(7,8)')
  assert.ok(document.result.errors.length)
  assert.equal(document.result.editablePoints.has(1), false)
  assert.deepEqual(document.deleteRows(new Set([1])), new Set([1, 2, 3, 4]))
  assert.equal(document.source, 'Z=(7,8)')
  assert.deepEqual(document.result.errors, [])
})

test('Restrict is a command with no value, displayed point, editable alias, or assignable result', () => {
  const result = evaluateProgram(parseProgram('P=Point(Circle((0,0),1))\nRestrict(P,P.x==0)', true))
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1])
  assert.equal(result.lineValues.has(2), false)
  assert.equal(result.editablePoints.has(2), false)
  assert.equal(result.completions.has(2), false)
  const assigned = runProgram('P=Point(Circle((0,0),1))\nr=Restrict(P,P.x==0)\nQ=r\nZ=(7,8)')
  assert.deepEqual(assigned.errors.map(error => error.row), [2, 3])
  assert.match(assigned.errors[0].message, /does not return a value/)
  assert.equal(assigned.variables.has('r'), false)
  near(assigned.variables.get('P').point, { x: 1, y: 0 })
  const referenced = runProgram('P=Point(Circle((0,0),1))\nr=Restrict(P,P.y==0)\nRestrict(P,r.x==0)')
  assert.deepEqual(referenced.errors.map(error => error.row), [2, 3])
  assert.match(referenced.errors[1].message, /Variable 'r' is unavailable/)
})

test('deleting a restriction command alone keeps the point and removes only its constraint', () => {
  const document = createDocument('P=Point(Circle((0,0),2))\nQ=P\nRestrict(Q,P.x==3)\nR=Q')
  assert.ok(document.result.errors.length)
  assert.deepEqual(document.deleteRows(new Set([3])), new Set([3]))
  assert.equal(document.source, 'P=Point(Circle((0,0),2))\nQ=P\nR=Q')
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.variables.get('R'), document.result.variables.get('P'))
})

const circumcenterRestriction = 'A=(0.8381,-2.234)\nB=(0.8627,-3.718)\nC=(3.739,-3.673)\nc,a,b,t=Polygon(A,B,C)\nD=Point(Line(B,C))\nI_1=Center(Circle(A,B,D))\nI_2=Center(Circle(A,D,C))\nRestrict(D,Distance(I_1,Line(B,C))==Distance(I_2,Line(B,C)))'

function triangleFoot(document) {
  const a = document.result.variables.get('A').point, b = document.result.variables.get('B').point, c = document.result.variables.get('C').point
  const dx = c.x - b.x, dy = c.y - b.y
  const ratio = ((a.x - b.x) * dx + (a.y - b.y) * dy) / (dx * dx + dy * dy)
  return { x: b.x + ratio * dx, y: b.y + ratio * dy }
}

test('the reported circumcenter restriction can be dragged back to the foot beside an undefined circle', () => {
  const document = createDocument(circumcenterRestriction)
  const before = document.snapshot(), foot = triangleFoot(document)
  const drag = document.beginPointMove(5)
  assert.ok(drag.move({ x: foot.x + 0.001, y: foot.y + 0.002 }))
  near(position(document, 'D'), foot, 1e-7)
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
  move(document, 5, foot.x - 0.001, foot.y + 0.002)
  near(position(document, 'D'), foot, 1e-7)
})

test('the foot branch remains continuous while the reported triangle changes between acute and obtuse', () => {
  const document = createDocument(circumcenterRestriction)
  const foot = triangleFoot(document)
  move(document, 5, foot.x + 0.001, foot.y)
  for (let i = 0; i < 200; i++) {
    const phase = i / 30
    move(document, 1, 0.8381 + 0.4 * Math.sin(phase), -2.234 + 0.2 * Math.cos(phase))
    near(position(document, 'D'), triangleFoot(document), 1e-7)
  }
  for (let i = 0; i < 40; i++) {
    move(document, 2, 0.8627 + 0.04 * Math.sin(i / 10), -3.718 + 0.03 * Math.cos(i / 10))
    near(position(document, 'D'), triangleFoot(document), 1e-7)
    move(document, 3, 3.739 + 0.03 * Math.cos(i / 10), -3.673 + 0.02 * Math.sin(i / 10))
    near(position(document, 'D'), triangleFoot(document), 1e-7)
  }
  // A large move can leave the local neighborhood; the fallback must still discover the foot.
  move(document, 1, 1.2, -2.1)
  near(position(document, 'D'), triangleFoot(document), 1e-7)
})

test('local continuation resolves clustered roots without repeating a global scan', () => {
  const curve = runProgram('g=Line((0,0),(1,0))').variables.get('g')
  for (const roundoff of [false, true]) {
    let previous = pointOnCurve(curve, { x: 0.12345, y: 0 })
    let calls = 0
    for (let i = 1; i <= 100; i++) {
      const root = 0.12345 + i * 0.0001
      const search = restrictionSearch(curve, point => {
        calls++
        const residual = (point.x - root) * (point.x - root - 0.0007)
        const value = roundoff ? Math.round(residual / 1e-12) * 1e-12 + 5e-13 : residual
        return [{ value, relation: 'equal' }]
      }, previous)
      previous = search.nearest(previous, previous, previous, true)
      near(previous, { x: root, y: 0 }, 1e-7)
    }
    assert.ok(calls < 5000, `${calls} evaluations repeated full scans rather than continuing a nearby root`)
  }
})

test('local continuation crosses angular seams and IsParallel works as a moving condition', () => {
  for (const curve of ['Circle((0,0),1)', 'Graph("x^2-y^2=1")']) {
    const document = createDocument(`A=(0,0.01)\nP=Point(${curve})\nRestrict(P,P.y==A.y)`)
    move(document, 2, -4, 0.01)
    for (const y of [0.005, 0.001, -0.001, -0.005, -0.01, 0.01]) {
      move(document, 1, 0, y)
      const x = curve.startsWith('Circle') ? -Math.sqrt(1 - y * y) : -Math.sqrt(1 + y * y)
      near(position(document), { x, y }, 1e-7)
    }
  }
  const parallel = createDocument('A=(-2,0)\nP=Point(Circle((0,0),1))\nRestrict(P,IsParallel(Line(A,P),Graph("y=0")))')
  move(parallel, 2, -4, 0)
  move(parallel, 1, -2, 0.01)
  near(position(parallel), { x: -Math.sqrt(1 - 0.0001), y: 0.01 }, 1e-7)
})
