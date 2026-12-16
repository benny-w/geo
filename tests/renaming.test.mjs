/* Definition renames preserve reference syntax, constructor inputs, and ordinary replacement behavior. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { renameReferences } = await import(moduleUrl('src/language/rename.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

test('batch renames preserve inputs and rewrite references once through swaps and cycles', () => {
  const document = createDocument('A=Point()\nB=(4,0)\nC=(0,3)\na,b,c,shape=Polygon(A,B,C)\nQ=A\nd=AB\nGraph("y=A.x+B.y")\ns=Slider(0,10)\nt=Slider(0,10)\nu=s+t')
  document.beginPointMove(1).move({ x: 1 / 3, y: 2 / 3 })
  document.beginSliderMove(8).move(3.7)
  document.beginSliderMove(9).move(6.2)
  const before = document.snapshot()
  const edits = [
    { row: 1, name: 'B' }, { row: 2, name: 'C' }, { row: 3, name: 'A' },
    { row: 4, side: 'a', name: 'b' }, { row: 4, side: 'b', name: 'a' },
    { row: 8, name: 't' }, { row: 9, name: 's' },
  ]
  assert.equal(typeof document.renameObjects(edits.slice(0, -1)), 'string')
  assert.deepEqual(document.snapshot(), before)
  assert.equal(typeof document.renameObjects(edits), 'object')
  assert.equal(document.source, 'B=Point()\nC=(4,0)\nA=(0,3)\nb,a,c,shape=Polygon(B,C,A)\nQ=B\nd=(B C)\nGraph("y=B.x+C.y")\nt=Slider(0,10)\ns=Slider(0,10)\nu=t+s')
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('Q').point, { x: 1 / 3, y: 2 / 3 })
  assert.deepEqual(document.snapshot().namedSliders.get('t'), before.namedSliders.get('s'))
  assert.deepEqual(document.snapshot().namedSliders.get('s'), before.namedSliders.get('t'))
})

test('swapping two curve names preserves each curve’s tracked intersection branches', () => {
  const document = createDocument('O=(0,0)\nc=Circle(O,1)\nd=Circle(O,2)\nA=Point()\np=TangentList(A,c)\nq=TangentList(A,d)')
  for (const angle of [0, 1, 2, 3, 4]) document.beginPointMove(4).move({ x: 3 * Math.cos(angle), y: 3 * Math.sin(angle) })
  const before = ['p', 'q'].map(name => document.result.variables.get(name))
  assert.equal(typeof document.renameObjects([{ row: 2, name: 'd' }, { row: 3, name: 'c' }]), 'object')
  assert.deepEqual(['p', 'q'].map(name => document.result.variables.get(name)), before)
})

test('explicit point renames update dependencies independently of editor preferences and retain inputs', () => {
  const document = createDocument('Old=Point()\nA=Point()\nB=(4,0)\ng=Line(A,B)\nP=Point(g)\nQ=A\nGraph("y=A.x")\nd=AB',
    () => ({ deletedNames: true, lineHistory: true, renameReferences: false }))
  document.beginPointMove(1).move({ x: 9, y: 9 })
  document.updateSource(document.source.replace('Old=Point()\n', ''))
  document.beginPointMove(1).move({ x: 1 / 3, y: 2 / 3 })
  document.beginPointMove(4).move({ x: 2, y: 1 })
  const before = document.snapshot()
  const constrained = document.result.variables.get('P').point
  assert.equal(typeof document.renameObject(1, ' Old '), 'object')
  assert.equal(document.source, 'Old=Point()\nB=(4,0)\ng=Line(Old,B)\nP=Point(g)\nQ=Old\nGraph("y=Old.x")\nd=(Old B)')
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('Old').point, { x: 1 / 3, y: 2 / 3 })
  assert.deepEqual(document.result.variables.get('P').point, constrained)
  const renamed = document.snapshot()
  document.restore(before)
  document.restore(renamed)
  document.beginPointMove(5).move({ x: 3, y: 2 })
  assert.deepEqual(document.result.variables.get('Old').point, { x: 3, y: 2 })
})

test('explicit renames support aliases, fixed points, constrained points, and anonymous points', () => {
  const document = createDocument('A=(0,0)\nB=(4,0)\ng=Line(A,B)\nP=Point(g)\nQ=P\nM=Midpoint(A,B)\nPoint()')
  document.beginPointMove(4).move({ x: 3, y: 2 })
  document.beginPointMove(7).move({ x: 1 / 3, y: 2 / 3 })
  assert.equal(typeof document.renameObject(5, "Q'"), 'object')
  assert.ok(document.source.includes("Q'=P"), 'renames the alias rather than its origin')
  assert.equal(typeof document.renameObject(4, 'R_{1}'), 'object')
  assert.deepEqual(document.result.variables.get('R_{1}').point, { x: 3, y: 0 })
  assert.ok(document.source.includes("Q'=R_{1}"))
  assert.equal(typeof document.renameObject(6, 'N'), 'object')
  assert.equal(document.beginPointMove(6), undefined)
  assert.equal(typeof document.renameObject(7, 'S'), 'object')
  assert.ok(document.source.endsWith('S = Point()'))
  assert.deepEqual(document.result.variables.get('S').point, { x: 1 / 3, y: 2 / 3 })
  assert.deepEqual(document.result.errors, [])
})

test('invalid explicit renames leave document state intact', () => {
  const document = createDocument('A=Point()\nB=(2,0)\ng=Line(A,B)\nunknown=Z')
  const before = document.snapshot()
  for (const name of ['', '  ', '2P', 'P Q', 'A_{', 'Point', 'B', 'g']) {
    assert.equal(typeof document.renameObject(1, name), 'string', name)
    assert.deepEqual(document.snapshot(), before, name)
  }
  assert.equal(typeof document.renameObject(4, 'h'), 'string')
  assert.deepEqual(document.snapshot(), before)
})

test('explicit renames comment dangling references while preserving other rows and stored inputs', () => {
  const source = '  old=Z\nA=Point()\nB=(2,0)\ng=Line(A,B)\nGraph("y=Z.x")\nRestrict(B,"B.x==Z.x")\nZed=1\n// Z\nGraph("x=0") // Z\nPoint()'
  const document = createDocument(source)
  const point = { x: 1 / 3, y: 2 / 3 }
  document.beginPointMove(2).move(point)
  document.beginPointMove(10).move({ x: 7, y: 8 })
  const before = document.snapshot()
  assert.equal(typeof document.renameObject(2, 'Z'), 'object')
  assert.equal(document.source, '  // old=Z\nZ=Point()\nB=(2,0)\ng=Line(Z,B)\n// Graph("y=Z.x")\n// Restrict(B,"B.x==Z.x")\nZed=1\n// Z\nGraph("x=0") // Z\nPoint()')
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('Z').point, point)
  assert.deepEqual(document.result.lineValues.get(10).point, { x: 7, y: 8 })
  const after = document.snapshot()
  document.restore(before)
  assert.equal(document.source, source)
  document.restore(after)
  assert.deepEqual(document.result.variables.get('Z').point, point)
})

test('a rename cannot comment out its own definition or change dangling references on a no-op', () => {
  const document = createDocument('A=(0,0)\nQ=A\nold=Z')
  const before = document.snapshot()
  assert.equal(typeof document.renameObject(2, 'A'), 'string')
  assert.deepEqual(document.snapshot(), before)
  assert.equal(typeof document.renameObject(1, 'A'), 'object')
  assert.equal(document.source, before.source)
})

test('a reference conflict identifies the requested name, its original object, and the reference row', () => {
  const source = 'A=(0,0)\nB=(2,0)\nLine(A,AB)'
  const document = createDocument(source)
  assert.equal(document.renameObjects([{ row: 3, name: 'AB' }]),
    'Cannot rename the object on line 3 to “AB”. That name is already referenced on line 3.')
  assert.equal(document.source, source)
})

test('explicit renames retain tangent identities and branch ordering', () => {
  const document = createDocument('O=(0,0)\nc=Circle(O,1)\nA=Point()\nt=TangentList(A,c)')
  document.beginPointMove(3).move({ x: 2, y: 0 })
  for (const angle of [1, 2, 3, 4]) {
    document.beginPointMove(3).move({ x: 2 * Math.cos(angle), y: 2 * Math.sin(angle) })
  }
  const before = document.result.variables.get('t')
  document.renameObject(3, 'P')
  assert.deepEqual(document.result.variables.get('t'), before)
  assert.ok([...document.snapshot().intersections.pairs.keys()].some(key => key.includes('name:P')))
})

test('explicit curve renames preserve constrained positions and tracked tangent branches', () => {
  const document = createDocument('O=(0,0)\nc=Circle(O,1)\nP=Point(c)\nA=(2,0)\nt=TangentList(A,c)\nq=c')
  document.beginPointMove(3).move({ x: 0, y: -1 })
  const point = document.result.variables.get('P')
  const tangents = document.result.variables.get('t')
  const curve = document.result.variables.get('c')
  assert.equal(typeof document.renameObject(2, 'circle'), 'object')
  assert.equal(document.source, 'O=(0,0)\ncircle=Circle(O,1)\nP=Point(circle)\nA=(2,0)\nt=TangentList(A,circle)\nq=circle')
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P'), point)
  assert.deepEqual(document.result.variables.get('t'), tangents)
  assert.deepEqual(document.result.variables.get('q'), curve)
  assert.ok([...document.snapshot().intersections.pairs.keys()].some(key => key.includes('name:circle')))
})

test('explicit slider renames retain the active value and identity over stale name memory', () => {
  const document = createDocument('old=Slider(0,10)\na=Slider(0,10)\nb=a+1')
  document.beginSliderMove(1).move(9)
  document.beginSliderMove(2).move(3.7)
  document.updateSource('a=Slider(0,10)\nb=a+1')
  const input = document.snapshot().lineSliders.get(1)
  assert.equal(typeof document.renameObject(1, 'old'), 'object')
  assert.equal(document.source, 'old=Slider(0,10)\nb=old+1')
  assert.deepEqual(document.snapshot().namedSliders.get('old'), input)
  assert.equal(document.result.variables.get('old').value, 3.7)
  assert.equal(document.result.variables.get('b').value, 4.7)
  const renamed = document.snapshot()
  document.beginSliderMove(1).move(5)
  document.restore(renamed)
  assert.equal(document.result.variables.get('old').value, 3.7)
})

test('polygon renames preserve named sides, reject side-name collisions, and update region references', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nC=(0,2)\n  a, b, c, shape = Polygon(A,B,C)\narea=Area(shape)\nside=a')
  const before = document.snapshot()
  assert.equal(typeof document.renameObject(4, 'b'), 'string')
  assert.deepEqual(document.snapshot(), before)
  assert.equal(typeof document.renameObject(4, 'triangle'), 'object')
  assert.equal(document.source, 'A=(0,0)\nB=(2,0)\nC=(0,2)\n  a, b, c, triangle = Polygon(A,B,C)\narea=Area(triangle)\nside=a')
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.variables.get('area').value, 2)
  assert.equal(document.result.variables.get('side').kind, 'curve')
})

test('anonymous curves can receive names and retain geometry', () => {
  const document = createDocument('  Graph("x^2+2*y^2=1") // keep comment')
  const geometry = document.result.graphs[0].equation
  assert.equal(typeof document.renameObject(1, 'ellipse'), 'object')
  assert.equal(document.source, '  ellipse = Graph("x^2+2*y^2=1") // keep comment')
  assert.deepEqual(document.result.graphs[0].equation, geometry)
  assert.deepEqual(document.result.errors, [])
})

test('renames tolerate the editor adding a trailing empty row to GUI-created source', () => {
  for (const explicitRange of [false, true]) {
    for (const deleteFirst of [false, true]) {
      const document = createDocument()
      document.appendPoint({ x: 0, y: 0 })
      document.appendPoint({ x: 2, y: 0 })
      document.appendLine('A', 'B')
      if (deleteFirst) {
        document.updateSource(document.source.replace('A =', ' =') + '\n',
          explicitRange ? { start: 0, end: 1 } : undefined, true)
      }
      const source = document.source.replace(deleteFirst ? ' =' : 'A =', 'P =')
      document.updateSource(source.endsWith('\n') ? source : source + '\n',
        explicitRange ? { start: 0, end: deleteFirst ? 0 : 1 } : undefined, true)
      assert.equal(document.source, 'P = (0, 0)\nB = (2, 0)\na = Line(P, B)\n')
      assert.deepEqual(document.result.errors, [])
    }
  }
})

test('adding and removing apostrophes renames whole references and preserves point dragging', () => {
  const document = createDocument('B=(1,2)\nBB=(3,4)\nQ=B\nGraph("y=B.x+BB.x")\nRestrict(B,"B.x>0")')
  let name = 'B'
  for (const next of ["B'", "B''", "B'_{1}", "B_{1}'", 'B']) {
    document.updateSource(next + document.source.slice(name.length), { start: 0, end: name.length }, true)
    assert.equal(document.source,
      `${next}=(1,2)\nBB=(3,4)\nQ=${next}\nGraph("y=${next}.x+BB.x")\nRestrict(${next},"${next}.x>0")`)
    assert.deepEqual(document.result.errors, [])
    name = next
  }
  document.updateSource("B'" + document.source.slice(1), { start: 1, end: 1 }, true)
  const saved = document.snapshot()
  document.beginPointMove(3).move({ x: 5, y: 6 })
  assert.ok(document.source.startsWith("B'=(5,6)\n"))
  assert.deepEqual(document.result.variables.get('Q').point, { x: 5, y: 6 })
  document.restore(saved)
  assert.deepEqual(document.result.variables.get("B'").point, { x: 1, y: 2 })
})

test('scripted names retain references, literal dragging, and snapshots through renames', () => {
  const document = createDocument('A=(1,2)\nQ=A\nGraph("y=A.x")')
  document.updateSource('A_{52}^2=(1,2)\nQ=A\nGraph("y=A.x")', { start: 1, end: 1 }, true)
  assert.equal(document.source, 'A_{52}^2=(1,2)\nQ=A_{52}^2\nGraph("y=A_{52}^2.x")')
  assert.deepEqual(document.result.errors, [])
  document.beginPointMove(2).move({ x: 3, y: 4 })
  assert.equal(document.source, 'A_{52}^2=(3,4)\nQ=A_{52}^2\nGraph("y=A_{52}^2.x")')
  const saved = document.snapshot()
  document.updateSource(document.source.replace('A_{52}^2=', 'B^{3}='), { start: 0, end: 8 }, true)
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('B^{3}').point, { x: 3, y: 4 })
  assert.equal(document.source, 'B^{3}=(3,4)\nQ=B^{3}\nGraph("y=B^{3}.x")')
  document.restore(saved)
  assert.deepEqual(document.result.variables.get('A_{52}^2').point, { x: 3, y: 4 })
})

test('typing and deleting scripted names keeps reference identity through unfinished braces and markers', () => {
  const document = createDocument('A=Point()\nQ=A')
  document.beginPointMove(1).move({ x: 1 / 3, y: 2 / 3 })
  let length = 1
  for (const name of ['A_', 'A_{', 'A_{5', 'A_{52', 'A_{52}', 'A_{52}^', 'A_{52}^2',
    'A_{52}^', 'A_{52}', 'A_{52', 'A_{5', 'A_{', 'A_', 'A']) {
    const source = document.source
    document.updateSource(name + source.slice(length), { start: 0, end: length }, true)
    length = name.length
    if (['A_', 'A_{52}', 'A_{52}^2', 'A'].includes(name)) {
      assert.deepEqual(document.result.errors, [], name)
      assert.deepEqual(document.result.variables.get('Q').point, { x: 1 / 3, y: 2 / 3 })
      assert.equal(document.source.split('\n')[1], `Q=${name}`)
    }
  }
})

test('reference edits distinguish whole identifiers, assignment targets, members, calls, strings, and numbers', () => {
  const source = 'A=(1,2)\nAA=A\nA_1=2A\nitems=[A,A.x,other.A,A(A)]\nA,B=Pair(A)\n"A"\ne=1e3+A\ng=Line(A,'
  assert.equal(renameReferences(source, 'A', 'LongName'),
    'A=(1,2)\nAA=LongName\nA_1=2LongName\nitems=[LongName,LongName.x,other.A,A(LongName)]\nA,B=Pair(LongName)\n"A"\ne=1e3+LongName\ng=Line(LongName,')
  assert.equal(renameReferences('1e3+e', 'e', 'value'), '1e3+value')
})

test('equation and restriction strings update their variables, including escapes and superscripts', () => {
  const source = 'Graph("x²+y²=A.x+AA.x")\nRestrict(A,"A.x>0 && A.y<B.y")\n[Graph("x=\\u0041.x"),"A"]'
  assert.equal(renameReferences(source, 'A', 'P'),
    'Graph("x²+y²=P.x+AA.x")\nRestrict(P,"P.x>0 && P.y<B.y")\n[Graph("x=P.x"),"A"]')
  assert.equal(renameReferences('bad=A+@\n"unterminated A\nvalid=A', 'A', 'P'),
    'bad=A+@\n"unterminated A\nvalid=P')
})

test('renames preserve full precision, aliases, constrained parameters, and other stored inputs', () => {
  const document = createDocument('A=Point()\nB=(4,0)\ng=Line(A,B)\nP=Point(g)\nQ=Point()\nAlias=A\nA.x')
  document.beginPointMove(1).move({ x: 1 / 3, y: 2 / 3 })
  document.beginPointMove(4).move({ x: 2, y: 1 })
  document.beginPointMove(5).move({ x: 7 / 3, y: 8 / 3 })
  const before = document.snapshot()
  const constrained = document.result.variables.get('P').point
  document.updateSource(document.source.replace('A=Point()', 'Renamed=Point()'), { start: 0, end: 1 }, true)
  assert.equal(document.source, 'Renamed=Point()\nB=(4,0)\ng=Line(Renamed,B)\nP=Point(g)\nQ=Point()\nAlias=Renamed\nRenamed.x')
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('Renamed').point, { x: 1 / 3, y: 2 / 3 })
  assert.deepEqual(document.result.variables.get('Alias').point, { x: 1 / 3, y: 2 / 3 })
  assert.deepEqual(document.result.variables.get('P').point, constrained)
  assert.deepEqual(document.result.variables.get('Q').point, { x: 7 / 3, y: 8 / 3 })
  assert.deepEqual(document.snapshot().byLine, before.byLine)
  const renamed = document.snapshot()
  document.restore(before)
  assert.equal(document.source, before.source)
  document.restore(renamed)
  assert.deepEqual(document.result.errors, [])
  document.beginPointMove(6).move({ x: 2, y: 3 })
  assert.deepEqual(document.result.variables.get('Renamed').point, { x: 2, y: 3 })
})

test('a temporarily empty or occupied name retains the original reference identity', () => {
  for (const prefix of ['', '  ']) {
    const document = createDocument(`${prefix}A = (1,2)\nB=(3,4)\nC=A`)
    document.updateSource(`${prefix} = (1,2)\nB=(3,4)\nC=A`, { start: prefix.length, end: prefix.length + 1 }, true)
    document.updateSource(`${prefix}B = (1,2)\nB=(3,4)\nC=A`, { start: prefix.length, end: prefix.length }, true)
    assert.ok(document.source.endsWith('C=A'))
    document.updateSource(`${prefix}B1 = (1,2)\nB=(3,4)\nC=A`, { start: prefix.length + 1, end: prefix.length + 1 }, true)
    assert.ok(document.source.endsWith('C=B1'))
    assert.deepEqual(document.result.errors, [])
  }
})

test('collisions, ambiguous definitions, expression edits, and full replacements leave references alone', () => {
  for (const [source, next, edit] of [
    ['A=(1,2)\nB=(3,4)\nC=A', 'B=(1,2)\nB=(3,4)\nC=A', { start: 0, end: 1 }],
    ['A=(1,2)\nC=A', 'Point=(1,2)\nC=A', { start: 0, end: 1 }],
    ['A=(1,2)\nA=(3,4)\nC=A', 'P=(1,2)\nA=(3,4)\nC=A', { start: 0, end: 1 }],
    ['A=(1,2)\nC=A+P', 'P=(1,2)\nC=A+P', { start: 0, end: 1 }],
    ['A=(1,2)\nC=A', 'P=(3,4)\nC=A', { start: 0, end: 7 }],
    ['A=(1,2)\nC=A', 'P=(1,2)\nC=A', { start: 0, end: 7 }],
  ]) {
    const document = createDocument(source)
    document.updateSource(next, edit, true)
    assert.equal(document.source, next)
  }
})

test('ordinary source replacement and snapshot restoration do not continue an unfinished rename', () => {
  const document = createDocument('A=(1,2)\nC=A')
  const before = document.snapshot()
  document.updateSource('=(1,2)\nC=A', { start: 0, end: 1 }, true)
  document.restore(before)
  document.updateSource('P=(1,2)\nC=A')
  assert.equal(document.source, 'P=(1,2)\nC=A')
})

test('other single-name definitions update dependents using the same rename behavior', () => {
  const document = createDocument('A=(0,0)\ng=Circle(A,2)\nP=Point(g)')
  document.beginPointMove(3).move({ x: 0, y: 2 })
  const before = document.result.variables.get('P').point
  document.updateSource('A=(0,0)\nc=Circle(A,2)\nP=Point(g)', { start: 8, end: 9 }, true)
  assert.equal(document.source, 'A=(0,0)\nc=Circle(A,2)\nP=Point(c)')
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P').point, before)
})
