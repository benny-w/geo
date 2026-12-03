/*
 * Tests parsing, evaluation, curves, points, arithmetic, errors, and prepared programs.
 * number() evaluates source and reads a numeric variable; circleRadius() validates
 * and reads a circular path radius; the local evaluate() helper reruns a prepared
 * program with a supplied point coordinate. Test callbacks verify language behavior
 * and row-local recovery without displaying failed intermediate geometry.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { conicPaths } = await import(moduleUrl('src/geometry/conics.ts'))
const { clipLine } = await import(moduleUrl('src/geometry/lines.ts'))
const bounds = { left: -30, right: 30, bottom: -30, top: 30 }

test('apostrophes form distinct names in assignments, references, graph equations, and scripts', () => {
  const result = runProgram(`B=(1,2)
B'=(3,4)
B''=B'
r'=2
r'1=3
C'_{1}=(5,6)
D_{1}'=(7,8)
g=Line(B,B')
Graph("y=B'.x*x+r'^2")
a=2r'+r'1
b'=r'^2
u',v',w',t'=Polygon(B,B',C'_{1})`)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.variables.get('B').point, { x: 1, y: 2 })
  assert.deepEqual(result.variables.get("B''").point, { x: 3, y: 4 })
  assert.deepEqual(result.variables.get("C'_{1}").point, { x: 5, y: 6 })
  assert.deepEqual(result.variables.get("D_{1}'").point, { x: 7, y: 8 })
  assert.equal(result.variables.get('a').value, 7)
  assert.equal(result.variables.get("b'").value, 4)
  assert.equal(result.variables.get("u'").kind, 'curve')
  assert.equal(result.variables.get("v'").kind, 'curve')
  assert.equal(result.variables.get("t'").kind, 'region')
  assert.deepEqual(result.dependencyGraph.references.get(9), new Set(["B'", "r'"]))
  const { a, b, c } = result.lineValues.get(9).equation.line
  assert.equal(-a / b, 3)
  assert.equal(c / b, 4)
  const failed = runProgram("B'=@\nQ=B'\nC=(0,0)")
  assert.deepEqual(failed.errors.map(error => [error.row, error.kind]), [[1, 'syntax'], [2, 'value']])
  assert.match(failed.errors[1].message, /definition failed/)
  assert.deepEqual(failed.graphs.map(graph => graph.name), ['C'])
})

test('apostrophes cannot delimit strings and malformed strings fail only their source row', () => {
  for (const source of ["Graph('x=1')", "Graph('x=1\")", `Graph("x=1')`,
    "Restrict(P,'P.x>0')", "a='text'", "'B'=(1,2)"]) {
    const result = runProgram(`${source}\nGraph("y=2")`)
    assert.deepEqual(result.errors.map(error => [error.row, error.kind]), [[1, 'syntax']], source)
    assert.deepEqual(result.graphs.map(graph => graph.row), [2], source)
  }
})

test('braced scripts form names in definitions, references, and graph equations without changing ordinary powers', () => {
  const result = runProgram('A_{52}^2=(1,2)\nB^{3}_{i}=(3,4)\ng=Line(A_{52}^2,B^{3}_{i})\nQ=A_{52}^2\nGraph("y=A_{52}^2.x*x+B^{3}_{i}.y")\na_1=3\na=a_1^2\nb=2^3^2')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.variables.get('Q').point, { x: 1, y: 2 })
  assert.equal(result.graphs[0].name, 'A_{52}^2')
  assert.deepEqual(result.dependencyGraph.references.get(3), new Set(['A_{52}^2', 'B^{3}_{i}']))
  assert.equal(result.variables.get('a').value, 9)
  assert.equal(result.variables.get('b').value, 512)
  const failed = runProgram('A_{52}^2=@\nB=A_{52}^2\nC=(0,0)')
  assert.deepEqual(failed.errors.map(error => error.row), [1, 2])
  assert.match(failed.errors[1].message, /definition failed/)
  assert.deepEqual(failed.graphs.map(graph => graph.name), ['C'])
})

test('Line constructs drawable infinite lines through named, aliased, and inline points', () => {
  const result = runProgram('A=(1,2)\nB=(3,6)\nC=A\ng=Line(C,B)\nh=g\nLine((2,3),(2,-1))\nLine((3,4),(-1,4))\nLine((0,0),(1e-100,1e-100))')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 5, 6, 7, 8])
  assert.strictEqual(result.variables.get('h'), result.variables.get('g'))
  assert.deepEqual(result.dependencyGraph.references.get(4), new Set(['C', 'B']))
  assert.deepEqual(result.dependencyGraph.dependencies.get(4), new Set([3, 2]))
  for (const [row, points] of [
    [4, [{ x: 1, y: 2 }, { x: 3, y: 6 }]],
    [6, [{ x: 2, y: 3 }, { x: 2, y: -1 }]],
    [7, [{ x: 3, y: 4 }, { x: -1, y: 4 }]],
    [8, [{ x: 0, y: 0 }, { x: 1e-100, y: 1e-100 }]],
  ]) {
    const equation = result.lineValues.get(row).equation
    assert.equal(equation.kind, 'line')
    const { a, b, c } = equation.line
    for (const point of points) assert.ok(Math.abs(a * point.x + b * point.y - c) < 1e-12)
    const endpoints = clipLine(equation.line, bounds)
    assert.equal(endpoints.length, 2)
    for (const point of endpoints) {
      assert.ok(Math.abs(a * point.x + b * point.y - c) < 1e-12)
      assert.ok(Math.abs(point.x) === 30 || Math.abs(point.y) === 30)
    }
  }
})

test('Line argument and coincident-point errors stay local and hide intermediate geometry', () => {
  for (const [expression, message] of [
    ['Line()', 'Line() expects two points or a point and a line, ray, or segment.'],
    ['Line(Point())', 'Line() expects two points or a point and a line, ray, or segment.'],
    ['Line(Point(),(1,2),(3,4))', 'Line() expects two points or a point and a line, ray, or segment.'],
    ['Line(1,(2,3))', 'Line() expects two points or a point and a line, ray, or segment.'],
    ['Line((2,3),Circle((0,0),1))', 'Line() expects two points or a point and a line, ray, or segment.'],
    ['Line(Point(),Point())', 'Line() requires two distinct points.'],
    ['Line((2,-3),(2,-3))', 'Line() requires two distinct points.'],
  ]) {
    const result = runProgram(`g=${expression}\nh=g\nGraph("y=0")`)
    assert.deepEqual(result.errors, [
      { row: 1, kind: 'value', message },
      { row: 2, kind: 'value', message: "Variable 'g' is unavailable because its definition failed." },
    ], expression)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3], expression)
  }
  assert.deepEqual(runProgram('Line=2').errors, [{ row: 1, kind: 'syntax', message: "'Line' is reserved." }])
})

test('prepared Line calls follow point moves and recover after coincidence', () => {
  const lines = parseProgram('A=Point()\nB=(2,3)\nC=A\ng=Line(C,B)\nh=g\nGraph("x=0")')
  for (const point of [{ x: -1, y: 3 }, { x: 2, y: 3 }, { x: 2, y: -1 }]) {
    const result = evaluateProgram(lines, new Map([[1, point]]))
    if (point.x === 2 && point.y === 3) {
      assert.deepEqual(result.errors.map(error => error.row), [4, 5])
      assert.equal(result.errors[0].message, 'Line() requires two distinct points.')
      assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 6])
    } else {
      assert.deepEqual(result.errors, [])
      const { a, b, c } = result.variables.get('g').equation.line
      assert.equal(a * point.x + b * point.y, c)
      assert.equal(a * 2 + b * 3, c)
      assert.strictEqual(result.variables.get('h'), result.variables.get('g'))
    }
    assert.deepEqual([...result.editablePoints], [[1, 1], [2, 2], [3, 1]])
  }
})

test('centralized diagnostics preserve messages, columns, and source rows through evaluation', () => {
  for (const [source, message, kind = 'value'] of [
    ['a=@', "Unexpected character '@' at column 3.", 'syntax'],
    ['a="text', 'Unterminated string at column 3.', 'syntax'],
    ['a="\\q"', 'Invalid string escape at column 3.', 'syntax'],
    ['a=2+', 'Expected an expression at column 5.', 'syntax'],
    ['a=(2', "Expected ')' at column 5.", 'syntax'],
    ['a=1 2', "Unexpected token '2' at column 5.", 'syntax'],
    ['a=Point().', 'Expected a coordinate name at column 11.', 'syntax'],
    ['a=missing', "Undefined variable 'missing'."],
    ['a=1/0', 'Undefined.'],
    ['a=sqrt()', 'sqrt() expects one numeric argument.'],
    ['a=Graph("y=sqrt()")', 'sqrt() expects one numeric argument.'],
  ]) {
    const lines = parseProgram(`\n${source}\nb=a+1\nGraph("x=1")`)
    const expected = [
      { row: 2, kind, message },
      { row: 3, kind: 'value', message: "Variable 'a' is unavailable because its definition failed." },
    ]
    for (let pass = 0; pass < 2; pass++) {
      const result = evaluateProgram(lines)
      assert.deepEqual(result.errors, expected, source)
      assert.deepEqual(result.graphs.map(graph => graph.row), [4], source)
    }
  }
})

test('points support default construction, coordinate pairs, aliases, and numeric coordinates', () => {
  const result = runProgram('a=Point()\nb=(1,-2)\nc=b\nd=(b.x+2,sqrt(16))\nb.x\nb.y\nr=-b.y^2+d.x\n(3,4).y')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.variables.get('a'), { kind: 'point', point: { x: 0, y: 0 } })
  assert.deepEqual(result.variables.get('b'), { kind: 'point', point: { x: 1, y: -2 } })
  assert.strictEqual(result.variables.get('c'), result.variables.get('b'))
  assert.deepEqual(result.variables.get('d').point, { x: 3, y: 4 })
  assert.equal(result.lineValues.get(5).value, 1)
  assert.equal(result.lineValues.get(6).value, -2)
  assert.equal(result.variables.get('r').value, -1)
  assert.equal(result.lineValues.get(8).value, 4)
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4])
  assert.equal(number('a=(1+2)*3'), 9)
  assert.deepEqual(runProgram('(1,0)').graphs, [{ row: 1, equation: { kind: 'point', point: { x: 1, y: 0 } } }])
})

test('invalid points and coordinate access fail locally without displaying intermediates', () => {
  for (const source of [
    'a=Point(1)', 'a=(1,)', 'a=(1,2,3)', 'a=(1,1/0)', 'a=(1e999,2)',
    'a=(Point(),0)', 'a=Point()+1', 'a=Point().z', 'a=(1).x',
    'a=Graph("x=0").y', 'a=missing.x', 'Point=2', 'a=Point().__proto__',
  ]) {
    const result = runProgram(`${source}\nb=a.x\nc=(3,4)`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], source)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3], source)
  }
})

test('graph equations use point coordinates as numeric constants', () => {
  const result = runProgram('P=(2,4)\nQ=P\nGraph("(x-P.x)^2+(y-Q.y)^2=1")\nGraph("x=P.x+sqrt(P.y)")')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4])
  const circle = conicPaths(result.graphs[2].equation.conic, bounds, 0.01)[0]
  assert.equal(circle.kind, 'ellipse')
  assert.ok(Math.abs(circle.center.x - 2) < 1e-10)
  assert.ok(Math.abs(circle.center.y - 4) < 1e-10)
  assert.ok(Math.abs(circle.rx - 1) < 1e-10)
  assert.ok(Math.abs(circle.ry - 1) < 1e-10)
  const { a, b, c } = result.graphs[3].equation.line
  assert.equal(b, 0)
  assert.equal(c / a, 4)
})

test('point coordinate errors in graph equations stay scoped to their source rows', () => {
  for (const [setup, equation, error] of [
    ['P=(2,4)', 'x=P.z', /Unknown point coordinate/],
    ['P=2', 'x=P.x', /requires a point/],
    ['', 'x=P.y', /Undefined variable 'P'/],
    ['P=(1,1\/0)', 'x=P.x', /definition failed/],
    ['P=(2,4)', 'y=(x-P.x)^3', /Powers of coordinate expressions/],
    ['P=(2,4)', 'y=1\/(x-P.x)', /Cannot divide/],
  ]) {
    const result = runProgram(`${setup}\nGraph("${equation}")\nGraph("x+y=1")`)
    assert.match(result.errors.find(error => error.row === 2).message, error)
    assert.equal(result.graphs.at(-1).row, 3)
  }
})

function number(source, name = 'a') {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get(name)?.kind, 'number')
  return result.variables.get(name).value
}

function circleRadius(result) {
  assert.equal(result.graphs.length, 1)
  const path = conicPaths(result.graphs[0].equation.conic, bounds, 0.01)[0]
  assert.equal(path.kind, 'ellipse')
  assert.ok(Math.abs(path.rx - path.ry) < 1e-10)
  return path.rx
}

test('requested numeric variables and implicit multiplication feed Graph', () => {
  const result = runProgram('a = 5\nb = 2a^2\nGraph("x^2+y^2=10b")')
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('a').value, 5)
  assert.equal(result.variables.get('b').value, 50)
  assert.ok(Math.abs(circleRadius(result) - Math.sqrt(500)) < 1e-10)
})

test('arithmetic has conventional precedence, right-associative powers, and unary signs', () => {
  for (const [source, expected] of [
    ['a=2+3*4', 14], ['a=(2+3)*4', 20], ['a=2^3^2', 512],
    ['a=-2^2', -4], ['a=(-2)^2', 4], ['a=2^-3', 0.125],
    ['a=8/2*2', 8], ['a=---2', -2], ['a=.5+1e-2+2E-2', 0.53],
    ['a=2(3+4)', 14], ['a=(2+1)(4-1)', 9], ['b=3\na=2b^2+b*(b+1)', 30],
    ['a=4^(1/2)', 2], ['a=1--2', 3],
  ]) assert.equal(number(source), expected, source)
})

test('division errors invalidate dependent definitions without stopping independent lines', () => {
  const result = runProgram('a = 1/0\nGraph("x^2+y^2 = 1")\nb = a+1\nc = b+1\nd = 7')
  assert.deepEqual(result.errors.map(error => error.row), [1, 3, 4])
  assert.match(result.errors[0].message, /^Undefined\.$/)
  assert.match(result.errors[1].message, /'a'.*definition failed/)
  assert.match(result.errors[2].message, /'b'.*definition failed/)
  assert.equal(circleRadius(result), 1)
  assert.equal(result.variables.get('d').value, 7)
  assert.ok(!result.variables.has('a') && !result.variables.has('b'))
})

test('graph strings support numeric parameters, parentheses, and coordinate products', () => {
  const result = runProgram('r=2+1\nGraph("(x-1)^2+(y+2)^2=r^2")\nGraph("2x*y=2r")')
  assert.deepEqual(result.errors, [])
  const path = conicPaths(result.graphs[0].equation.conic, bounds, 0.01)[0]
  assert.equal(path.kind, 'ellipse')
  assert.ok(Math.abs(path.center.x - 1) < 1e-10)
  assert.ok(Math.abs(path.center.y + 2) < 1e-10)
  assert.ok(Math.abs(path.rx - 3) < 1e-10)
  assert.equal(result.graphs[1].equation.kind, 'conic')
})

test('standalone and assigned curves draw, including curve aliases; arithmetic rejects curves', () => {
  const result = runProgram('g=Graph("x+y=1")\nh=g\na=g+1\nGraph("xy=2")')
  assert.equal(result.variables.get('g').kind, 'curve')
  assert.equal(result.variables.get('h').kind, 'curve')
  assert.equal(result.lineValues.get(4).kind, 'curve')
  assert.equal(result.graphs[2].equation.kind, 'conic')
  assert.equal(result.graphs.length, 3)
  assert.strictEqual(result.graphs[0].equation, result.variables.get('g').equation)
  assert.strictEqual(result.graphs[1].equation, result.variables.get('h').equation)
  assert.deepEqual(result.errors.map(error => error.row), [3])
  assert.match(result.errors[0].message, /received a curve/)
  assert.equal(runProgram('g=Graph("x+y=1")').graphs.length, 1)
})

test('failed expressions do not display intermediate graphs or prevent later graph assignments', () => {
  const result = runProgram('a=Graph("x+y=1")+1\nc=Graph("x^2+y^2=1")\nb=3')
  assert.deepEqual(result.errors.map(error => error.row), [1])
  assert.equal(circleRadius(result), 1)
  assert.strictEqual(result.graphs[0].equation, result.variables.get('c').equation)
})

test('duplicate definitions reject both rows and dependent lines', () => {
  const result = runProgram('a=1\nb=a+1\na=2\nGraph("x+y=1")')
  assert.deepEqual(result.errors.map(error => error.row), [1, 2, 3])
  assert.match(result.errors[0].message, /defined more than once/)
  assert.match(result.errors[1].message, /definition failed/)
  assert.equal(result.graphs.length, 1)
  assert.equal(result.variables.size, 0)
})

test('undefined, failed, and reserved names have clear errors', () => {
  const result = runProgram('a=b+1\nb=2\nc=\nd=c+1\nx=3\nGraph=4\nGraph("x+y=1")')
  assert.deepEqual(result.errors.map(error => error.row), [1, 3, 4, 5, 6])
  assert.match(result.errors[0].message, /Undefined variable 'b'/)
  assert.match(result.errors[2].message, /'c'.*definition failed/)
  assert.match(result.errors[3].message, /reserved/)
  assert.equal(result.graphs.length, 1)
  assert.equal(number('__proto__=3\na=__proto__+1'), 4)
})

test('graph errors do not stop subsequent graphs', () => {
  const result = runProgram('a=1/0\nGraph("x^2+y^2=a")\nGraph("y=x^3")\nGraph("y=1/x")\nGraph("x+y=1")')
  assert.deepEqual(result.errors.map(error => error.row), [1, 2, 3, 4])
  assert.match(result.errors[1].message, /definition failed/)
  assert.equal(result.graphs.length, 1)
})

test('invalid syntax, unsupported calls, string values, and non-real results fail locally', () => {
  for (const source of [
    'a=1/0', 'a=0/0', 'a=1e999', 'a=1e308*10', 'a=(-1)^.5', 'a=0^-1',
    'a="text"', 'a=1 2', 'a=2+', 'a=(2+1', 'a=2=3=4', 'a=2**3',
    'Graph()', 'Graph(2)', 'Graph("x=1", 2)', 'Graph("x=1)', 'Graph("x+y=")',
    'Graph("x^2+y^2=1/0")', 'Foo(2)', 'a=globalThis.process.exit()',
  ]) {
    const result = runProgram(`${source}\nGraph("x+y=1")`)
    assert.equal(result.errors.length, 1, source)
    assert.equal(result.errors[0].row, 1, source)
    assert.equal(result.graphs.length, 1, source)
  }
})

test('line numbers survive empty lines and reevaluation never reuses stale values', () => {
  const result = runProgram('a=2\n\nGraph("x^2+y^2=a^2")\n  \nb=missing')
  assert.deepEqual(result.errors.map(error => error.row), [5])
  assert.equal(circleRadius(result), 2)
  const parsed = parseProgram('r=3\nGraph("x^2+y^2=r^2")')
  assert.equal(circleRadius(evaluateProgram(parsed)), 3)
  assert.equal(circleRadius(evaluateProgram(parsed)), 3)
  assert.equal(runProgram('Graph("x^2+y^2=r^2")').graphs.length, 0)
  assert.deepEqual(runProgram(' \n').errors, [])
})

test('sqrt supports zero, decimals, nested calls, variables, and arithmetic', () => {
  for (const [source, expected] of [
    ['a=sqrt(0)', 0], ['a=sqrt(25)', 5], ['a=sqrt(.25)', .5],
    ['a=sqrt(sqrt(81))', 3], ['r=9\na=2sqrt(r)+1', 7],
    ['a=sqrt(3^2+4^2)', 5], ['a=sqrt(9)^2', 9],
  ]) assert.equal(number(source), expected, source)
  const result = runProgram('sqrt(4)\nGraph("x+y=1")')
  assert.deepEqual(result.errors, [])
  assert.equal(result.graphs.length, 1)
})

test('sqrt of numeric parameters works inside graph equations', () => {
  const result = runProgram('r=16\nc=Graph("x^2+y^2=sqrt(r)")')
  assert.deepEqual(result.errors, [])
  assert.equal(circleRadius(result), 2)
  const nested = runProgram('Graph("x^2+y^2=sqrt(sqrt(256))")')
  assert.deepEqual(nested.errors, [])
  assert.equal(circleRadius(nested), 2)
})

test('sqrt errors remain local and failed definitions invalidate dependents', () => {
  const result = runProgram('a=sqrt(-1)\nGraph("x^2+y^2=1")\nb=a+1')
  assert.deepEqual(result.errors.map(error => error.row), [1, 3])
  assert.match(result.errors[0].message, /^Undefined\.$/)
  assert.equal(circleRadius(result), 1)
  for (const source of [
    'a=sqrt()', 'a=sqrt(1,2)', 'a=sqrt("9")', 'a=sqrt(Graph("x+y=1"))',
    'a=sqrt(missing)', 'a=sqrt(1/0)', 'sqrt=3',
    'Graph("x^2+y^2=sqrt(-1)")', 'Graph("y=sqrt(x)")',
    'Graph("y=sqrt(x^2)")', 'Graph("y=sqrt()")', 'Graph("y=sqrt(1,2)")',
  ]) {
    const result = runProgram(`${source}\nGraph("x^2+y^2=1")`)
    assert.deepEqual(result.errors.map(error => error.row), [1], source)
    assert.equal(circleRadius(result), 1, source)
  }
})

test('free point origins distinguish signed literals, calculated points, and alias chains', () => {
  const result = runProgram('A=(-3,+4)\nB=A\nC=B\nt=2\nD=(t,4)\nE=(1+2,4)\nPoint()\n(3,4)\nF=D\nG=Point()')
  assert.deepEqual(result.errors, [])
  assert.deepEqual([...result.editablePoints], [[1, 1], [2, 1], [3, 1], [7, 7], [8, 8], [10, 10]])
})

test('Point accepts one curve, retains editable aliases, and keeps extracted/nested points fixed', () => {
  const result = runProgram('w=Circle((0,0),1)\nP=Point(w)\nQ=P\nPoint(Graph("y=2"))\na=[Point(w)]\nR=a[0]\nS=R\nP.x')
  assert.deepEqual(result.errors, [])
  assert.deepEqual([...result.editablePoints], [[2, 2], [3, 2], [4, 4]])
  assert.deepEqual(result.variables.get('P').point, { x: 1, y: 0 })
  assert.deepEqual(result.lineValues.get(4).point, { x: 0, y: 2 })
  assert.deepEqual([...result.dependencyGraph.references.get(2)], ['w'])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 6, 7])
  for (const source of ['Point(1)', 'Point((0,0))', 'Point([])', 'Point(1,2)']) {
    assert.match(runProgram(source).errors[0].message, /no arguments or one curve argument/)
  }
  const invalid = runProgram('w=Graph("x^2+y^2=-1")\nP=Point(w)\nQ=P\nPoint(Graph("x=3"))')
  assert.deepEqual(invalid.errors.map(error => [error.row, error.kind]), [[2, 'value'], [3, 'value']])
  assert.match(invalid.errors[0].message, /curve with real points/)
  assert.deepEqual(invalid.lineValues.get(4).point, { x: 3, y: 0 })
})

test('prepared graph syntax is reused while point inputs, coefficients, and value errors change', () => {
  const lines = parseProgram('A=Point()\nB=A\nGraph("x+x+x-(5+4)=B.x")\nGraph("A.x*x^2+y=0")\nr=sqrt(A.x)\ns=r+1\nGraph("x+=0")\nGraph("y=1")')
  // Source strings are not consumed again after preparation, including invalid syntax.
  lines[2].statement.expression.arguments[0].value = 'invalid replacement'
  lines[6].statement.expression.arguments[0].value = 'x=0'
  const evaluate = x => evaluateProgram(lines, new Map([[1, { x, y: 2 }]]))
  const positive = evaluate(3)
  assert.deepEqual(positive.errors.map(error => error.row), [7])
  const line = positive.graphs.find(graph => graph.row === 3).equation.line
  assert.equal(line.c / line.a, 4)
  assert.equal(positive.graphs.find(graph => graph.row === 4).equation.kind, 'conic')
  const negative = evaluate(-1)
  assert.deepEqual(negative.errors.map(error => [error.row, error.kind]), [[5, 'value'], [6, 'value'], [7, 'syntax']])
  assert.deepEqual(negative.variables.get('B').point, { x: -1, y: 2 })
  const zero = evaluate(0)
  assert.equal(zero.graphs.find(graph => graph.row === 4).equation.kind, 'line')
  assert.deepEqual(zero.errors.map(error => error.row), [7])
  assert.equal(zero.variables.get('s').value, 1)
  assert.ok(zero.graphs.some(graph => graph.row === 8))
})

test('prepared diagnostics retain kinds for graph syntax, definitions, and cached value failures', () => {
  for (const [source, kind] of [
    ['a=2+', 'syntax'], ['a=@', 'syntax'], ['a=Graph("x+=0")', 'syntax'],
    ['a=Graph("x=1/0")', 'value'], ['a=Graph("y=x^3")', 'value'],
    ['a=missing', 'value'], ['a=Point(1)', 'value'], ['a=sqrt(-1)', 'value'],
    ['x=2', 'syntax'], ['a=1\na=2', 'syntax'],
  ]) {
    const lines = parseProgram(`${source}\nGraph("y=1")`)
    for (let pass = 0; pass < 2; pass++) {
      const result = evaluateProgram(lines)
      assert.ok(result.errors.length > 0, source)
      assert.ok(result.errors.every(error => error.kind === kind), source)
      assert.equal(result.graphs.at(-1).row, lines.at(-1).row)
    }
  }
})

test('lists support literals, aliases, nesting, expression indices, and postfix precedence', () => {
  const result = runProgram('a=[1,2,3]\nb=a\na[0]\n[1,2,3][0]\ni=0\na[i+1]\n[[1,2],[3]][0][1]\n-[2][0]^2\n[[(3,4)]][0][0].x\n[]\n([5])[0]\n2[3][0]')
  assert.deepEqual(result.errors.map(error => error.row), [12])
  assert.strictEqual(result.variables.get('a'), result.variables.get('b'))
  for (const [row, expected] of [[3, 1], [4, 1], [6, 2], [7, 2], [8, -4], [9, 3], [11, 5]]) {
    assert.equal(result.lineValues.get(row).value, expected)
  }
  assert.deepEqual(result.lineValues.get(10), { kind: 'list', items: [] })
  assert.deepEqual(result.graphs, [])
})

test('mixed lists display only extracted geometry and extracted points remain fixed', () => {
  const result = runProgram('A=(1,2)\na=[A,Graph("x=3"),[4],Point()]\nP=a[0]\nQ=P\na[1]\na[3]')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 3, 4, 5, 6])
  assert.deepEqual([...result.editablePoints], [[1, 1]])
  assert.strictEqual(result.variables.get('P'), result.variables.get('A'))
  assert.equal(result.variables.get('a').items[2].kind, 'list')
})

test('polygon indexing exposes ordered outputs with ordinary index validation and row-local recovery', () => {
  const result = runProgram('p=Polygon((0,0),(2,0),(0,2))\ne=p[0]\nr=p[3]\np[4]\np[-1]\np[0.5]\np[missing]\n7')
  assert.equal(result.variables.get('e'), result.variables.get('p').edges[0])
  assert.equal(result.variables.get('r'), result.variables.get('p').region)
  assert.deepEqual(result.errors.map(({ row, message }) => [row, message]), [
    [4, 'List index is out of range.'],
    [5, 'List index is out of range.'],
    [6, 'List indices must be integers.'],
    [7, "Undefined variable 'missing'."],
  ])
  assert.equal(result.lineValues.get(8).value, 7)
})

test('list errors stay local and invalidate dependent definitions', () => {
  for (const [expression, message, kind = 'value'] of [
    ['1[0]', 'Indexing requires a list or polygon.'],
    ['Point()[0]', 'Indexing requires a list or polygon.'],
    ['[1][.5]', 'List indices must be integers.'],
    ['[1][[]]', 'List indices must be integers.'],
    ['[1][-1]', 'List index is out of range.'],
    ['[1][1]', 'List index is out of range.'],
    ['[][0]', 'List index is out of range.'],
    ['[1,]', 'Expected an expression at column 6.', 'syntax'],
    ['[1', "Expected ']' at column 5.", 'syntax'],
  ]) {
    const result = runProgram(`a=${expression}\nb=a\n7`)
    assert.deepEqual(result.errors, [
      { row: 1, kind, message },
      { row: 2, kind: 'value', message: "Variable 'a' is unavailable because its definition failed." },
    ], expression)
    assert.equal(result.lineValues.get(3).value, 7)
  }
  for (const expression of ['[1,missing]', '[1,1/0]', '["text"]', '[1]+[2]', '-[1]', '[1].length', '[1][0]=2=3', '[1][:]', '[1][]']) {
    const result = runProgram(`${expression}\n8`)
    assert.equal(result.errors.length, 1, expression)
    assert.equal(result.lineValues.get(2).value, 8)
  }
})

test('prepared lists and graph indexing follow point inputs and retain dependencies', () => {
  const lines = parseProgram('P=Point()\ni=0\na=[P.x,P]\nn=a[i]\nGraph("y=a[i]*x")\na[1].y\nGraph("x=[P][i].y")')
  for (const x of [2, -3]) {
    const result = evaluateProgram(lines, new Map([[1, { x, y: 4 }]]))
    assert.deepEqual(result.errors, [])
    assert.equal(result.variables.get('n').value, x)
    assert.equal(result.lineValues.get(6).value, 4)
    const line = result.lineValues.get(5).equation.line
    assert.equal(-line.a / line.b, x)
    assert.deepEqual(result.dependencyGraph.references.get(3), new Set(['P']))
    assert.deepEqual(result.dependencyGraph.references.get(5), new Set(['a', 'i']))
    assert.deepEqual(result.dependencyGraph.references.get(7), new Set(['P', 'i']))
  }
  const failed = runProgram('a=[missing,other]\ni=missingIndex\na[i]')
  assert.deepEqual(failed.dependencyGraph.references.get(1), new Set(['missing', 'other']))
  assert.deepEqual(failed.dependencyGraph.references.get(3), new Set(['a', 'i']))
})
