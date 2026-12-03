/* External/internal subsets of tracked common tangents, including limits and aliases. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { polePoint } = await import(moduleUrl('src/geometry/polarity.ts'))

const items = (result, name) => result.variables.get(name).items
const names = ['ExternalTangentList', 'ExternalTangent', 'InternalTangentList', 'InternalTangent']

function subsets(source) {
  return runProgram(`${source}\nexternal=ExternalTangentList(a,b)\ninternal=InternalTangentList(a,b)\nall=TangentList(a,b)`)
}

test('circle tangent subsets classify separated, touching, overlapping, nested, and collapsed circles', () => {
  for (const [r1, x, y, r2, external, internal] of [
    [1,4,0,1,2,2], [1,2,0,1,2,1], [1,1,0,1,2,0],
    [2,1,0,1,1,0], [2,-1,0,1,1,0], [2,.5,0,1,0,0],
    [2,0,0,1,0,0], [1,0,4,1,2,2], [1,0,-2,1,2,1],
    [0,4,0,1,0,0], [1,4,0,0,0,0], [0,0,0,0,0,0],
    [2,5,3,1,2,2],
  ]) {
    const result = subsets(`a=Circle((0,0),${r1})\nb=Circle((${x},${y}),${r2})`)
    assert.deepEqual(result.errors, [], JSON.stringify({ r1,x,y,r2 }))
    assert.equal(items(result,'external').length, external)
    assert.equal(items(result,'internal').length, internal)
    const all = items(result,'all')
    assert.equal(all.length, external+internal)
    assert.deepEqual(all, [...items(result,'external'),...items(result,'internal')])
    for (const [name, sameSide] of [['external',true],['internal',false]]) {
      for (const curve of items(result,name)) {
        assert.ok(all.some(line => line.equation === curve.equation))
        const { a,b,c } = curve.equation.line
        assert.equal(Math.sign(-c) === Math.sign(a*x+b*y-c), sameSide)
        assert.ok(Math.abs(Math.abs(c)-r1) < 1e-7)
        assert.ok(Math.abs(Math.abs(a*x+b*y-c)-r2) < 1e-7)
      }
    }
  }
})

test('common circle tangents default to external lines before internal lines through aliases and reversed arguments', () => {
  for (const pair of ['a,b', 'b,a', 'c,curves[0]']) {
    const result = runProgram(`a=Circle((0,0),2)\nb=Circle((5,3),1)\nc=a\ncurves=[b]\nall=TangentList(${pair})\nexternal=ExternalTangentList(a,b)\ninternal=InternalTangentList(a,b)\nfirst=Tangent(${pair})\nthird=Tangent(${pair},3)`)
    assert.deepEqual(result.errors, [])
    assert.deepEqual(items(result,'all'), [...items(result,'external'),...items(result,'internal')])
    assert.strictEqual(result.variables.get('first').equation,items(result,'external')[0].equation)
    assert.strictEqual(result.variables.get('third').equation,items(result,'internal')[0].equation)
    assert.equal(result.intersectionHistory.pairs.size,1)
  }
})

test('circle selectors return the first or one-based indexed subset item and display only extracted lines', () => {
  const result = runProgram('a=Circle((0,0),1)\nb=Circle((4,0),1)\nexternal=ExternalTangentList(a,b)\ninternal=InternalTangentList(a,b)\ne=ExternalTangent(a,b)\nf=ExternalTangent(b,a,1+1)\ng=InternalTangent(a,b)\nh=InternalTangent(b,a,2)\nk=external[0]\nm=h')
  assert.deepEqual(result.errors, [])
  for (const [name,list,index] of [['e','external',0],['f','external',1],['g','internal',0],['h','internal',1],['k','external',0]]) {
    assert.strictEqual(result.variables.get(name).equation,items(result,list)[index].equation)
  }
  assert.deepEqual(result.variables.get('h'),result.variables.get('m'))
  assert.deepEqual(result.graphs.map(graph => graph.row),[1,2,5,6,7,8,9,10])
  assert.equal(result.intersectionHistory.pairs.size,1)
  assert.equal(result.editablePoints.size,0)
})

test('reversed arguments and circle/line aliases share order and identity', () => {
  const result = runProgram('a=Circle((0,0),1)\nb=Circle((4,0),1)\nc=a\ncurves=[b]\nexternal=ExternalTangentList(c,curves[0])\nreverse=ExternalTangentList(b,a)\ne=ExternalTangent(c,b,2)\nf=ExternalTangent(a,b,2)\nall=TangentList(a,b)\ninternal=InternalTangentList(b,a)')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(items(result,'external'),items(result,'reverse'))
  assert.strictEqual(result.variables.get('e').equation,result.variables.get('f').equation)
  assert.equal(result.intersectionHistory.pairs.size,1)
})

test('circle recognition accepts graph, three-point, and reflected circles and rejects other curves', () => {
  for (const a of ['Graph("2x^2+2y^2=2")', 'Circle((1,0),(0,1),(-1,0))',
    'Reflect(Circle((0,0),1),Line((0,0),(1,2)))']) {
    const result = subsets(`a=${a}\nb=Circle((4,0),1)`)
    assert.deepEqual(result.errors, [], a)
    assert.equal(items(result,'external').length,2)
    assert.equal(items(result,'internal').length,2)
    assert.deepEqual(items(result,'all'), [...items(result,'external'),...items(result,'internal')])
  }
  for (const name of names) {
    const indexed = !name.endsWith('List')
    const error = `${name}() expects two circles${indexed ? ' and an optional integer index' : ''}.`
    for (const args of ['', 'Circle((0,0),1)', '1,2', 'Point(),Circle((0,0),1)',
      'Circle((0,0),1),[]', 'Graph("x^2+2y^2=1"),Circle((4,0),1)',
      'Circle((0,0),1),Graph("y=x^2")', 'Circle((0,0),1),Graph("x^2+y^2=-1")',
      'Circle((0,0),1),Line((0,0),(1,0))',
      'Circle((0,0),1),Circle((4,0),1),1,2']) {
      const result = runProgram(`g=${name}(${args})\nh=g\n7`)
      assert.deepEqual(result.errors.map(error => error.row),[1,2])
      assert.equal(result.errors[0].message,error)
      assert.equal(result.lineValues.get(3).value,7)
    }
    assert.equal(runProgram(`${name}=2`).errors[0].kind,'syntax')
  }
  for (const name of ['ExeternalTangentList','ExeternalTangent']) {
    const result = runProgram(`${name}(Circle((0,0),1),Circle((4,0),1))\n7`)
    assert.equal(result.errors[0].message,`Unknown function '${name}'.`)
    assert.equal(result.lineValues.get(2).value,7)
  }
})

test('subset selectors validate integer indices and bounds, and empty lists remain valid', () => {
  const pair = 'Circle((0,0),1),Circle((4,0),1)'
  for (const name of names.filter(name => !name.endsWith('List'))) {
    for (const index of ['.5','Point()','[]']) assert.equal(runProgram(`${name}(${pair},${index})`).errors[0].message,
      `${name}() expects two circles and an optional integer index.`)
    for (const index of ['0','-1','3','1e20']) assert.equal(runProgram(`${name}(${pair},${index})`).errors[0].message,'List index is out of range.')
    assert.equal(runProgram(`${name}(Circle((0,0),2),Circle((0,0),1))`).errors[0].message,'List index is out of range.')
  }
  for (const name of names.filter(name => name.endsWith('List'))) assert.equal(runProgram(`${name}(${pair},1)`).errors[0].message,
    `${name}() expects two circles.`)
})

test('coincident positive circles have infinitely many external tangents and no internal tangents', () => {
  for (const name of ['ExternalTangentList','ExternalTangent']) {
    const result = runProgram(`a=Circle((0,0),1)\nb=a\ng=${name}(a,b)\nh=g\n7`)
    assert.deepEqual(result.errors.map(error => error.row),[3,4])
    assert.equal(result.errors[0].message,'Conics have infinitely many common tangents.')
    assert.equal(result.lineValues.get(5).value,7)
  }
  const result = runProgram('a=Circle((0,0),1)\ninternal=InternalTangentList(a,a)\nInternalTangent(a,a)')
  assert.deepEqual(items(result,'internal'),[])
  assert.equal(result.errors[0].message,'List index is out of range.')
})

test('external and internal branches stay continuous during dragging while sharing the full tangent history', () => {
  const document = createDocument('P=(4,0)\na=Circle((0,0),1)\nb=Circle(P,1)\nexternal=ExternalTangentList(a,b)\ninternal=InternalTangentList(b,a)\nall=TangentList(a,b)\ne=ExternalTangent(b,a,2)\ni=InternalTangent(a,b,2)')
  const move = document.beginPointMove(1)
  let previous
  for (let step=0;step<=120;step++) {
    const angle=step*Math.PI/60
    move.move({x:4*Math.cos(angle),y:4*Math.sin(angle)})
    assert.deepEqual(document.result.errors, [])
    const curves = [...items(document.result,'external'),...items(document.result,'internal')]
    assert.deepEqual(items(document.result,'all'),curves)
    const contacts = curves.map(line => polePoint(line.equation.line,document.result.variables.get('a').equation.conic))
    if (previous) contacts.forEach((p,i) => assert.ok(Math.hypot(p.x-previous[i].x,p.y-previous[i].y)<.1))
    previous = contacts
    assert.strictEqual(document.result.variables.get('e').equation,items(document.result,'external')[1].equation)
    assert.strictEqual(document.result.variables.get('i').equation,items(document.result,'internal')[1].equation)
  }
  assert.equal(document.result.intersectionHistory.pairs.size,1)
})

test('circle subset histories recover after disappearance, cancellation, snapshots, and undo/redo', () => {
  const document = createDocument('P=(4,0)\na=Circle((0,0),2)\nb=Circle(P,1)\nexternal=ExternalTangentList(a,b)\ninternal=InternalTangentList(a,b)')
  const original = document.snapshot(), external = items(document.result,'external'), internal = items(document.result,'internal')
  const history = createHistory(original)
  const move = document.beginPointMove(1)
  move.move({x:2,y:0})
  assert.equal(items(document.result,'external').length,2)
  assert.equal(items(document.result,'internal').length,0)
  move.move({x:.5,y:0})
  assert.equal(items(document.result,'external').length,0)
  move.move({x:0,y:4})
  assert.deepEqual(document.result.errors, [])
  const saved = document.snapshot(), savedExternal = items(document.result,'external'), savedInternal = items(document.result,'internal')
  history.record(saved)
  move.cancel()
  assert.deepEqual(document.snapshot(),original)
  assert.deepEqual(items(document.result,'external'),external)
  assert.deepEqual(items(document.result,'internal'),internal)
  document.restore(history.step(-1))
  document.restore(history.step(1))
  assert.deepEqual(items(document.result,'external'),savedExternal)
  assert.deepEqual(items(document.result,'internal'),savedInternal)
  assert.equal(document.beginTranslation([4]),undefined)
})

test('classifying circle tangents preserves signs at tiny and large coordinate scales', () => {
  for (const radius of [1e-160,1e-10,1,1e100]) {
    const result = subsets(`a=Circle((0,0),${radius})\nb=Circle((${4*radius},0),${radius})`)
    assert.deepEqual(result.errors, [], String(radius))
    assert.equal(items(result,'external').length,2)
    assert.equal(items(result,'internal').length,2)
  }
})
