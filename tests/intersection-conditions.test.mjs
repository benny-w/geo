/* Candidate-local intersection conditions, dependencies, and document updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { Constructions } = await import(moduleUrl('src/language/constructions.ts'))
const { evaluateExpression } = await import(moduleUrl('src/language/evaluator.ts'))
const { parseStatement } = await import(moduleUrl('src/language/parser.ts'))
const { languagePreferences } = await import(moduleUrl('src/language/preferences.ts'))

const near = (actual, expected) => assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-7,
  JSON.stringify({ actual, expected }))
const curves = 'a=Circle((0,0),1)\nb=Graph("y=0")'

test('containment conditions bind the assigned name or self and work for standalone intersections', () => {
  const result = runProgram(`${curves}\nt=Polygon((0,-2),(3,-2),(0,2))
P=Intersect(a,b,1,IsContained(P,t))
Q=Intersect(a,b,1,IsContained(self,t))
Intersect(a,b,1,IsContained(self,t))
R=Q`)
  assert.deepEqual(result.errors, [])
  for (const row of [4, 5, 6, 7]) near(result.lineValues.get(row).point, { x: 1, y: 0 })
  assert.deepEqual([...result.editablePoints], [])
  for (const row of [4, 5, 6]) {
    assert.deepEqual(result.dependencyGraph.references.get(row), new Set(['a', 'b', 't']))
    assert.deepEqual(result.dependencyGraph.dependencies.get(row), new Set([1, 2, 3]))
  }
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 3, 3, 3, 4, 5, 6, 7])
})

test('indices count only matching candidates and preserve the tracked order of arbitrary conics', () => {
  const result = runProgram(`a=Graph("x^2+y^2=5")
b=Graph("xy=2")
hits=IntersectList(a,b)
P=Intersect(a,b,1,self.x>0)
Q=Intersect(b,a,2,Q.x>0 && self.y>0)
R=Intersect(a,b,1,self.x>0 && self.x==2)
S=Intersect(a,b,1,IsDistinct(self,P))`)
  assert.deepEqual(result.errors, [])
  const items = result.variables.get('hits').items
  const positive = items.filter(item => item.point.x > 0)
  near(result.variables.get('P').point, positive[0].point)
  near(result.variables.get('Q').point, positive[1].point)
  near(result.variables.get('R').point, { x: 2, y: 1 })
  near(result.variables.get('S').point, items.find(item => item.point !== positive[0].point).point)
  assert.deepEqual(result.dependencyGraph.references.get(7), new Set(['a', 'b', 'P']))
})

test('self is scoped to each condition, including nested intersection filters', () => {
  const result = runProgram(`${curves}
P=Intersect(a,b,1,self.x==Intersect(a,b,1,self.x<0).x)
Q=Intersect(a,b,1,self.x>P.x)
R=Intersect(a,b,1,R.x==self.x && self.x<0)
outside=self
valid=7`)
  assert.deepEqual(result.errors.map(error => error.row), [6])
  near(result.variables.get('P').point, { x: -1, y: 0 })
  near(result.variables.get('Q').point, { x: 1, y: 0 })
  near(result.variables.get('R').point, { x: -1, y: 0 })
  assert.equal(result.variables.get('valid').value, 7)
  assert.match(runProgram('self=(0,0)').errors[0].message, /reserved/)
})

test('filter validation, missing matches, and ordinary self references stay row-local', () => {
  for (const [expression, error] of [
    ['Intersect(a,b,1,self.x)', /requires a comparison or geometric condition/],
    ['Intersect(a,b,1,"self.x>0")', /Strings/],
    ['Intersect(a,b,2,self.x>0)', /out of range/],
    ['Intersect(a,b,1,self.x>2)', /out of range/],
    ['Intersect(a,b,1,IsContained(self,t))', /Undefined variable 't'/],
    ['Intersect(a,b,P.x,self.x>0)', /Undefined variable 'P'/],
    ['Intersect(P,b,1,self.x>0)', /Undefined variable 'P'/],
    ['Intersect(a,b,1,Q.x>0)', /Undefined variable 'Q'/],
  ]) {
    const result = runProgram(`${curves}\nP=${expression}\nQ=P\nindependent=7`)
    assert.deepEqual(result.errors.map(error => error.row), [3, 4], expression)
    assert.match(result.errors[0].message, error)
    assert.equal(result.variables.get('independent').value, 7)
  }
})

test('candidate evaluation does not reuse cached predicate values or publish trial history', () => {
  const expression = parseStatement('Intersect(Circle((0,0),1),Graph("y=0"),1,self.x<0)').expression
  const value = evaluateExpression(expression, name => { throw new Error(name) }, undefined, undefined,
    { key: 'test', constants: new Map() })
  near(value.point, { x: -1, y: 0 })
  const result = runProgram(`${curves}
P=Intersect(a,b,1,IsDistinct(self,Intersect(Circle((0,0),2),Graph("y=0"))))
hits=IntersectList(a,b)`)
  assert.deepEqual(result.errors, [])
  assert.equal(result.intersectionHistory.pairs.size, 1)
  assert.equal(result.intersections(result.variables.get('a'), result.variables.get('b')).trivialCount, 0)
})

test('restrictions reevaluate named candidate conditions without treating them as self-dependencies', () => {
  const result = runProgram('D=(0,0)\na=Circle((0,0),2)\nb=Graph("y=D.y")\nP=Intersect(a,b,1,P.x>0)\nRestrict(D,P.y==1)')
  assert.deepEqual(result.errors, [])
  near(result.variables.get('D').point, { x: 0, y: 1 })
  near(result.variables.get('P').point, { x: Math.sqrt(3), y: 1 })
  assert.deepEqual(result.dependencyGraph.dependencies.get(4), new Set([2, 3]))
})

test('tracked restriction trials leave unrelated downstream constructions to the document pass', () => {
  let downstreamCalls = 0
  const call = Constructions.prototype.call
  Constructions.prototype.call = function (name, args, value, key, expression) {
    if (key === 'name:D') downstreamCalls++
    return call.call(this, name, args, value, key, expression)
  }
  try {
    const result = runProgram(`P=Point(Circle((0,0),2))
c=Circle((0,0),1)
g=Line(P,(0,0))
X=Intersect(g,c,1)
Restrict(P,X.x==0)
D=Line(P,(4,5))`)
    assert.deepEqual(result.errors, [])
    assert.ok(Math.abs(result.variables.get('X').point.x) < 1e-9)
    assert.ok(result.isPointOnCurve(result.variables.get('P'), result.variables.get('D').equation))
    assert.ok(downstreamCalls > 0 && downstreamCalls <= 3, `${downstreamCalls} downstream constructions`)
  } finally { Constructions.prototype.call = call }
})

test('inline restriction selectors see the later definitions that establish trivial intersections', () => {
  const result = runProgram(`P=Point()
${curves}
Restrict(P,P==Intersect(a,b))
hits=IntersectList(a,b)
T=hits[0]`)
  assert.deepEqual(result.errors, [])
  near(result.variables.get('T').point, { x: 1, y: 0 })
  near(result.variables.get('P').point, { x: -1, y: 0 })
  assert.equal(result.restrictionSatisfaction.get(4), 100)
})

test('prepared conditions update and recover during dragging, with snapshot rollback', () => {
  const document = createDocument(`D=(1,0)\n${curves}
P=Intersect(a,b,1,self.x*D.x>0)
Q=Intersect(a,b,1,Q.x*D.x>0)
R=Intersect(a,b,1,R.x>D.y)
alias=Q`)
  const before = document.snapshot()
  const move = document.beginPointMove(1)
  move.move({ x: -1, y: 2 })
  assert.deepEqual(document.result.errors.map(error => error.row), [6])
  for (const name of ['P', 'Q', 'alias']) near(document.result.variables.get(name).point, { x: -1, y: 0 })
  move.move({ x: -1, y: 0 })
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('R').point, { x: 1, y: 0 })
  const after = document.snapshot()
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  near(document.result.variables.get('Q').point, { x: 1, y: 0 })
  document.restore(after)
  near(document.result.variables.get('Q').point, { x: -1, y: 0 })
  document.restore(before)
  near(document.result.variables.get('Q').point, { x: 1, y: 0 })
})

test('custom Intersect aliases use the same condition scope and dependencies', () => {
  const previous = languagePreferences.aliases
  try {
    languagePreferences.aliases = { Meet: 'Intersect' }
    const result = runProgram(`${curves}\nP=Meet(a,b,1,P.x<0 && self.x<0)`)
    assert.deepEqual(result.errors, [])
    near(result.variables.get('P').point, { x: -1, y: 0 })
    assert.deepEqual(result.dependencyGraph.references.get(3), new Set(['a', 'b']))
  } finally { languagePreferences.aliases = previous }
})
