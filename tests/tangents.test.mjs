/* Tangent geometry, language validation, incidence, and persistent branch tracking. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { intersectionPoints } = await import(moduleUrl('src/geometry/intersections.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))

function normalized(curve) {
  const { a, b, c } = curve.equation.line
  const scale = Math.hypot(a, b) * Math.sign(a || b)
  return [a / scale, b / scale, c / scale]
}
function sameLine(a, b, tolerance = 1e-7) {
  normalized(a).forEach((value, i) => assert.ok(Math.abs(value - normalized(b)[i]) < tolerance,
    JSON.stringify({ a: normalized(a), b: normalized(b) })))
}
function lines(result) { return result.variables.get('hits').items }
function checkTangents(point, curve, expectedCount) {
  const result = runProgram(`P=${point}\nc=${curve}\nhits=TangentList(P,c)`)
  assert.deepEqual(result.errors, [], `${point}; ${curve}`)
  assert.equal(lines(result).length, expectedCount, `${point}; ${curve}`)
  const p = result.variables.get('P').point, source = result.variables.get('c')
  for (const tangent of lines(result)) {
    const { a, b, c } = tangent.equation.line
    assert.ok(Math.abs(a * p.x + b * p.y - c) < 1e-7)
    assert.equal(tangent.equation.inequality, undefined)
    const contacts = intersectionPoints(tangent.equation, source.equation)
    assert.equal(contacts?.length, 1, JSON.stringify({ point, curve, contacts }))
    for (const value of [-2, 0, 3]) {
      const q = pointAt(tangent.parameterization, { value })
      assert.ok(Math.abs(a * q.x + b * q.y - c) < 1e-7)
    }
  }
  return result
}

test('circle tangents have zero, one, or two finite contacts and include vertical lines', () => {
  for (const [point, count] of [['(2,0)',2],['(1,0)',1],['(0,1)',1],['(.5,0)',0],['(0,0)',0]]) {
    checkTangents(point, 'Circle((0,0),1)', count)
  }
  const result = checkTangents('(1,2)', 'Circle((0,0),1)', 2)
  assert.ok(lines(result).some(line => Math.abs(line.equation.line.b) < 1e-12))
  checkTangents('(3,1)', 'Circle((1,1),(2,1),(1,2))', 2)
})

test('ellipses, parabolas, hyperbolas, rotated conics, and contacts at the supplied point', () => {
  for (const [point, curve, count] of [
    ['(4,0)','Graph("x^2/4+y^2=1")',2],
    ['(2,0)','Graph("x^2/4+y^2=1")',1],
    ['(0,-1)','Graph("y=x^2")',2],
    ['(0,0)','Graph("y=x^2")',1],
    ['(0,1)','Graph("y=x^2")',0],
    ['(1,0)','Graph("y=x^2")',2],
    ['(0,2)','Graph("xy=1")',1],
    ['(2,0)','Graph("x^2-y^2=1")',0],
    ['(0,2)','Graph("x^2-y^2=1")',2],
    ['(0,0)','Graph("x^2-y^2=1")',0],
    ['(3,0)','Graph("(x+y)^2+4(x-y)^2=4")',2],
    ['(0,0)','Graph("(x-2)^2+2(y-1)^2=1")',2],
  ]) checkTangents(point, curve, count)
})

test('line and degenerate conic tangents use real line components; isolated and empty curves have none', () => {
  for (const [point, curve, count] of [
    ['(3,0)','Line((0,0),(1,0))',1],
    ['(3,0)','Segment((0,0),(1,0))',1],
    ['(3,1)','Segment((0,0),(1,0))',0],
    ['(0,0)','Graph("xy=0")',2],
    ['(1,0)','Graph("xy=0")',1],
    ['(1,1)','Graph("xy=0")',0],
    ['(1,4)','Graph("x^2=1")',1],
    ['(0,0)','Graph("x^2=1")',0],
    ['(0,2)','Graph("(x+y-2)^2=0")',1],
    ['(0,0)','Circle((0,0),0)',0],
    ['(2,0)','Circle((0,0),0)',0],
    ['(0,0)','Graph("x^2+y^2=-1")',0],
  ]) {
    const result = runProgram(`hits=TangentList(${point},${curve})`)
    assert.deepEqual(result.errors, [], curve)
    assert.equal(lines(result).length, count, `${point}; ${curve}`)
    if (count === 2) assert.notDeepEqual(normalized(lines(result)[0]), normalized(lines(result)[1]))
  }
})

test('Tangent selects the first or one-based indexed item; lists and aliases display only extracted lines', () => {
  const source = 'P=(2,0)\nc=Circle((0,0),1)\nhits=TangentList(P,c)'
  const result = runProgram(`${source}\na=Tangent(P,c)\nb=Tangent(P,c,1+1)\nd=hits[0]\ne=b\nother=TangentList(P,c)\nf=Tangent(P,c)`)
  assert.deepEqual(result.errors, [])
  sameLine(result.variables.get('a'), lines(result)[0])
  sameLine(result.variables.get('b'), lines(result)[1])
  assert.deepEqual(result.variables.get('b'), result.variables.get('e'))
  assert.deepEqual(lines(result), result.variables.get('other').items)
  sameLine(result.variables.get('f'), lines(result)[0])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1,2,4,5,6,7,9])
  assert.deepEqual([...result.editablePoints], [[1,1]])
  assert.deepEqual(result.dependencyGraph.references.get(5), new Set(['P','c']))
})

test('tangent argument/index errors stay on their rows and function names are reserved', () => {
  const p = '(2,0)', c = 'Circle((0,0),1)'
  for (const name of ['TangentList', 'Tangent']) {
    const message = name === 'TangentList' ? 'TangentList() expects a point and a curve, or two conics.' :
      'Tangent() expects a point and a curve, or two conics, and an optional integer index.'
    for (const args of ['', p, `${p},${c},1,2`, `${c},${p}`, '1,2', `${p},[]`]) {
      const result = runProgram(`a=${name}(${args})\nb=a\n7`)
      assert.deepEqual(result.errors.map(error => error.row), [1,2])
      assert.equal(result.errors[0].message, message)
      assert.equal(result.lineValues.get(3).value, 7)
    }
    assert.equal(runProgram(`${name}=2`).errors[0].kind, 'syntax')
  }
  for (const index of ['.5', 'Point()', '[]']) {
    assert.equal(runProgram(`Tangent(${p},${c},${index})`).errors[0].message,
      'Tangent() expects a point and a curve, or two conics, and an optional integer index.')
  }
  for (const index of ['0', '-1', '3', '1e20']) {
    assert.equal(runProgram(`Tangent(${p},${c},${index})`).errors[0].message, 'List index is out of range.')
  }
  assert.equal(runProgram(`Tangent((0,0),${c})`).errors[0].message, 'List index is out of range.')
})

test('prepared tangents reevaluate index expressions and recover after disappearing', () => {
  const program = parseProgram('P=Point()\nc=Circle((0,0),1)\na=Tangent(P,c,P.y+1)\nb=a\nhits=TangentList(P,c)\n7')
  for (const [x,y,valid,count] of [[2,0,true,2],[2,1,true,2],[0,0,false,0],[1,1,true,2],[2,.5,false,2]]) {
    const result = evaluateProgram(program, new Map([[1,{x,y}]]))
    assert.equal(lines(result).length, count)
    assert.deepEqual(result.errors.map(error => error.row), valid ? [] : [3,4])
    if (valid) sameLine(result.variables.get('a'), lines(result)[y])
    assert.equal(result.lineValues.get(6).value, 7)
  }
})

function contact(result, tangent) {
  const hits = intersectionPoints(result.variables.get('c').equation, tangent.equation)
  assert.equal(hits.length, 1)
  return hits[0]
}
function near(a,b,tolerance=1e-7) {
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y) < tolerance, JSON.stringify({a,b}))
}

test('tangent contacts track continuously through solver order changes and share history through aliases', () => {
  const document = createDocument('P=Point()\nc=Circle((0,0),1)\nQ=P\nd=[c]\nhits=TangentList(P,c)\nother=TangentList(Q,d[0])\na=Tangent(Q,c,2)')
  const move = document.beginPointMove(1)
  let previous
  for (let step = 0; step <= 180; step++) {
    const angle = step * Math.PI / 90
    move.move({ x: 2*Math.cos(angle), y: 2*Math.sin(angle) })
    assert.deepEqual(document.result.errors, [])
    const contacts = lines(document.result).map(line => contact(document.result, line))
    if (previous) contacts.forEach((p,i) => assert.ok(Math.hypot(p.x-previous[i].x,p.y-previous[i].y) < .1))
    assert.deepEqual(lines(document.result), document.result.variables.get('other').items)
    sameLine(lines(document.result)[1], document.result.variables.get('a'))
    previous = contacts
  }
  assert.equal(document.result.intersectionHistory.pairs.size, 1)
})

test('tangents remember invisible branches and preserve snapshots, rollback, undo and redo', () => {
  const document = createDocument('P=(2,0)\nc=Circle((0,0),1)\nhits=TangentList(P,c)\na=hits[0]\nb=hits[1]')
  const history = createHistory(document.snapshot())
  const original = lines(document.result)
  const originalContacts = original.map(line => contact(document.result,line))
  const move = document.beginPointMove(1)
  move.move({ x:0,y:0 })
  assert.deepEqual(lines(document.result), [])
  move.move({ x:-2,y:0 })
  lines(document.result).forEach((line,i) => near(contact(document.result,line),
    { x: -originalContacts[i].x, y:-originalContacts[i].y }))
  const moved = lines(document.result)
  history.record(document.snapshot())
  document.restore(history.step(-1))
  lines(document.result).forEach((line,i) => sameLine(line,original[i]))
  document.restore(history.step(1))
  lines(document.result).forEach((line,i) => sameLine(line,moved[i]))
  const beforeCancel = document.snapshot()
  const cancelled = document.beginPointMove(1)
  cancelled.move({ x:0,y:0 })
  cancelled.cancel()
  assert.deepEqual(document.snapshot(), beforeCancel)
  assert.deepEqual(lines(document.result), moved)
})

test('tangent outputs retain point incidence for IntersectList without making coordinate coincidences proofs', () => {
  const result = runProgram('P=(1,0)\nc=Circle((0,0),P)\na=Tangent(P,c)\nQ=P\nhits=IntersectList(a,c)\nR=Intersect(a,c)')
  assert.deepEqual(result.errors, [])
  assert.strictEqual(result.variables.get('hits').items[0], result.variables.get('P'))
  assert.strictEqual(result.variables.get('R'), result.variables.get('P'))
})

test('list-contained points and their aliases share tangent history; independent inline constructions do not', () => {
  const result = runProgram('points=[(2,0)]\nc=Circle((0,0),1)\nq=points\nhits=TangentList(points[0],c)\nother=TangentList(q[0],c)\na=Tangent(q[0],c,2)')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(lines(result), result.variables.get('other').items)
  sameLine(result.variables.get('a'), lines(result)[1])
  assert.equal(result.intersectionHistory.pairs.size, 1)
  const independent = runProgram('P=(4,0)\nc=Circle((0,0),1)\nhits=[Tangent((2,0),c),Tangent(P,c)]')
  assert.deepEqual(independent.errors, [])
  assert.equal(independent.intersectionHistory.pairs.size, 2)
  assert.notDeepEqual(normalized(lines(independent)[0]), normalized(lines(independent)[1]))
})

test('small and translated tangent constructions retain distinct contacts across coordinate scales', () => {
  for (const radius of [1e-10,1,1e6]) {
    for (const origin of [0,3*radius]) {
      for (const angle of [0,.2,1,3]) {
        const p = { x:origin+2*radius*Math.cos(angle), y:origin+2*radius*Math.sin(angle) }
        const result = runProgram(`c=Circle((${origin},${origin}),${radius})\nhits=TangentList((${p.x},${p.y}),c)`)
        assert.deepEqual(result.errors, [])
        assert.equal(lines(result).length, 2)
        for (const tangent of lines(result)) {
          const q = contact(result,tangent)
          const nx = (q.x-origin)/radius, ny = (q.y-origin)/radius
          assert.ok(Math.abs(nx*nx+ny*ny-1) < 1e-7)
          assert.ok(Math.abs(nx*(p.x-q.x)/radius+ny*(p.y-q.y)/radius) < 1e-7)
        }
        const onCurve = { x:origin+radius*Math.cos(angle), y:origin+radius*Math.sin(angle) }
        const single = runProgram(`c=Circle((${origin},${origin}),${radius})\nhits=TangentList((${onCurve.x},${onCurve.y}),c)`)
        assert.deepEqual(single.errors, [])
        assert.equal(lines(single).length, 1)
        const { a,b } = lines(single)[0].equation.line
        assert.ok(Math.abs(a*Math.sin(angle)-b*Math.cos(angle)) < 1e-7)
      }
    }
  }
})

test('five-point conics and changing curve families retain valid tangents and recover from row errors', () => {
  checkTangents('(2,0)', 'Conic((1,0),(0,1),(-1,0),(0,-1),(.6,.8))', 2)
  const document = createDocument('P=(2,0)\nc=Circle((0,0),1)\nhits=TangentList(P,c)\na=Tangent(P,c)')
  const original = lines(document.result)
  const saved = document.snapshot()
  document.updateSource(document.source.replace('Circle((0,0),1)', 'Circle((0,0),-1)'))
  assert.deepEqual(document.result.errors.map(error => error.row), [2,3,4])
  document.updateSource(saved.source)
  lines(document.result).forEach((line,i) => sameLine(line,original[i]))
  document.updateSource(document.source.replace('Circle((0,0),1)', 'Graph("xy=0")'))
  assert.deepEqual(document.result.errors, [])
  assert.equal(lines(document.result).length, 1)
  document.restore(saved)
  lines(document.result).forEach((line,i) => sameLine(line,original[i]))
})
