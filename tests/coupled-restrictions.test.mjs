/* Coupled solves move original inputs atomically, retain history, and bound live work. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { jointProjection, jointEvaluationLimit, jointDimensionLimit, jointResidualLimit } =
  await import(moduleUrl('src/geometry/joint-projection.ts'))
const { isogonalConjugate } = await import(moduleUrl('src/geometry/isogonal.ts'))

function point(document, name) {
  assert.deepEqual(document.result.errors, [])
  return document.result.variables.get(name).point
}
function near(actual, expected, tolerance = 1e-7) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

const isogonalSource = `A = (-5.278,4.272)
B = (-7.604, -3.366)
C = (1.575, -3.889)
c, a, b, t = Polygon(A, B, C)
P=(-4.614,0.8593)
Q=(-5.719,-2.041)
R=IsogonalConjugate(P,A,Q,C)

Restrict(Q,IsogonalConjugate(Q,B,P,C)==R)

Restrict(P,IsogonalConjugate(P,A,R,B)==Q)`

function checkIsogonalDiagram(document) {
  const [a, b, c, p, q, r] = ['A', 'B', 'C', 'P', 'Q', 'R'].map(name => point(document, name))
  near(isogonalConjugate(p, [a, q, c]), r, 1e-9)
  near(isogonalConjugate(q, [b, p, c]), r, 1e-9)
  near(isogonalConjugate(p, [a, r, b]), q, 1e-9)
}

test('the reported isogonal restrictions solve immediately and retain their family through moves and reload', () => {
  const document = createDocument(isogonalSource)
  checkIsogonalDiagram(document)
  near(point(document, 'P'), { x: -4.614, y: 0.8593 }, 0.1)
  near(point(document, 'Q'), { x: -5.719, y: -2.041 }, 0.1)
  const before = document.snapshot()
  // Exercise both a fixed triangle input and the two restricted point handles.
  for (const row of [1, 5, 6]) {
    for (const step of document.prepareRestrictions()) void step
    const input = document.result.variables.get(row === 1 ? 'A' : row === 5 ? 'P' : 'Q').point
    const drag = document.beginPointMove(row)
    for (let i = 1; i <= 40; i++) {
      assert.ok(drag.move({ x: input.x + 0.2 * Math.sin(i / 10), y: input.y + 0.15 * Math.sin(i / 13) }))
      checkIsogonalDiagram(document)
    }
    const after = document.snapshot(), restored = createDocument()
    restored.restore(after)
    checkIsogonalDiagram(restored)
    restored.updateSource(restored.source + '\nn=42')
    checkIsogonalDiagram(restored)
    drag.cancel()
    assert.deepEqual(document.snapshot(), before)
  }
})

test('mutually restricted free points and aliases follow the dragged point together', () => {
  const document = createDocument('P=Point()\nQ=(2,0)\nR=P\nRestrict(R,P.x==Q.x)\nRestrict(Q,Q.y==P.y)\nM=Midpoint(P,Q)')
  assert.deepEqual([...document.result.restrictedPoints].sort(), [1, 2])
  for (const [x, y] of [[4, 3], [-8, 1], [2, -5]]) {
    const drag = document.beginPointMove(3)
    assert.equal(drag.constrained, true)
    assert.ok(drag.move({ x, y }))
    for (const name of ['P', 'Q', 'R', 'M']) near(point(document, name), { x, y })
  }
  assert.equal(document.translationTargets.has(1), false)
  assert.equal(document.translationTargets.has(2), false)
})

test('three-point components solve between upstream and downstream restricted points', () => {
  const document = createDocument('U=Point()\nP=Point()\nQ=Point()\nR=Point()\nZ=Point()\nRestrict(P,P.x+Q.x==U.x && P.y==0)\nRestrict(Q,Q.x+R.x==6 && Q.y==0)\nRestrict(R,R.x+P.x==4 && R.y==0)\nRestrict(Z,Z.x==P.x+R.x && Z.y==1)\nRestrict(U,U.x==8 && U.y==0)')
  near(point(document, 'P'), { x: 3, y: 0 })
  near(point(document, 'Q'), { x: 5, y: 0 })
  near(point(document, 'R'), { x: 1, y: 0 })
  near(point(document, 'Z'), { x: 4, y: 1 })
})

test('mixed free/curve restrictions reevaluate moving supporting curves in every joint trial', () => {
  const document = createDocument('P=Point()\ng=Line(P,P+(1,0))\nQ=Point(g)\nRestrict(P,P.y==Q.x)\nRestrict(Q,Q.x==2 && P.x==1)\nd=Distance(Q,g)')
  near(point(document, 'P'), { x: 1, y: 2 })
  near(point(document, 'Q'), { x: 2, y: 2 })
  assert.ok(document.result.variables.get('d').value < 1e-10)
  const input = document.snapshot().named.get('Q')
  assert.ok(Math.abs(input.parameters.find(p => p.kind === 'line').value - 1) < 1e-8)
})

test('curve parameters solve together on circles, rays, and segment endpoints', () => {
  for (const curve of ['Circle((0,0),1)', 'Segment((-1,0),(1,0))', 'Ray((-1,0),(0,0))']) {
    const document = createDocument(`P=Point(${curve})\nQ=Point()\nRestrict(P,P.x==Q.x && P.y==0)\nRestrict(Q,Q.x==P.x && Q.y==0)`)
    document.beginPointMove(1).move({ x: 1, y: 0 })
    near(point(document, 'P'), { x: 1, y: 0 })
    near(point(document, 'Q'), { x: 1, y: 0 })
    // Forward differences at the segment's upper bound must use the inward side.
    document.updateSource(document.source.replace('Q.x==P.x && Q.y==0', 'Q.x==P.x && Q.y==0 && Q.x==-1'))
    near(point(document, 'P'), { x: -1, y: 0 })
    near(point(document, 'Q'), { x: -1, y: 0 })
    const parameter = document.snapshot().named.get('P').parameters.find(p => p.kind === 'line')
    if (parameter) assert.ok(Math.abs(parameter.value) < 1e-7)
  }
})

test('coupled inequality regions and redundant conditions remain draggable', () => {
  const document = createDocument('P=Point()\nQ=Point()\nRestrict(P,P.x==Q.x && P.x>=0)\nRestrict(Q,Q.x==P.x && Q.y>=P.y)')
  document.beginPointMove(1).move({ x: 3, y: 4 })
  near(point(document, 'P'), { x: 3, y: 4 })
  assert.ok(point(document, 'Q').y >= 4 - 1e-8)
  document.beginPointMove(1).move({ x: -3, y: 2 })
  near(point(document, 'P'), { x: 0, y: 2 }, 1e-6)
  assert.ok(point(document, 'Q').x >= -1e-8)
})

test('impossible coupled systems hide their dependents locally and recover saved solutions', () => {
  const document = createDocument('A=(1,0)\nP=(1,0)\nQ=(1,0)\nRestrict(P,P.x==Q.x && P.y==0)\nRestrict(Q,P.x^2+Q.x^2==A.x && Q.y==0)\nM=Midpoint(P,Q)\nZ=(8,9)')
  near(point(document, 'P'), { x: Math.SQRT1_2, y: 0 })
  const saved = document.snapshot()
  document.beginPointMove(1).move({ x: -1, y: 0 })
  assert.deepEqual(document.result.errors.map(e => e.row), [4, 5, 6])
  assert.equal(document.result.variables.has('P'), false)
  assert.equal(document.result.variables.has('Q'), false)
  near(document.result.variables.get('Z').point, { x: 8, y: 9 })
  for (const name of ['P', 'Q']) assert.deepEqual(document.snapshot().named.get(name), saved.named.get(name))
  document.beginPointMove(1).move({ x: 1, y: 0 })
  for (const name of ['P', 'Q']) near(point(document, name), saved.named.get(name))
})

test('coupled literals and parameters share cancellation, undo, refresh, and isolated trial histories', () => {
  const source = 'P=(1,1)\nQ=Point(Circle((0,0),2))\nRestrict(P,P.x==Q.x && P.y==Q.y)\nRestrict(Q,Distance(Q,P)==0)'
  const document = createDocument(source)
  const before = document.snapshot(), history = createHistory(before)
  const drag = document.beginPointMove(1)
  drag.move({ x: -1, y: 3 })
  const changed = point(document, 'Q')
  near(point(document, 'P'), changed)
  assert.ok(changed.x < 0 && changed.y > 0)
  const after = document.snapshot()
  history.record(after)
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
  document.restore(after)
  document.updateSource(document.source + '\nn=42')
  near(point(document, 'P'), changed, 1e-10)
  const restored = createDocument()
  restored.restore(after)
  near(point(restored, 'P'), changed, 1e-10)
  document.restore(history.step(-1))
  assert.deepEqual(document.snapshot(), before)
  document.restore(history.step(1))
  assert.deepEqual(document.snapshot(), after)
  const lines = parseProgram(source)
  const inputs = new Map(after.byLine), intersections = structuredClone(after.intersections)
  const originalInputs = structuredClone(inputs)
  const result = evaluateProgram(lines, inputs, undefined, { row: 2, point: { x: 0, y: -3 } }, new Map(), intersections)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(inputs, originalInputs)
  assert.deepEqual(intersections, after.intersections)
})

const triangleSource = `A=(-3.659,3.488)
B=(-4.676,-3.124)
C=(5.882,-3.091)
c,a,b,t=Polygon(A,B,C)
D=Point(Segment(B,C))
E=Point(Segment(A,C))
I_a=Intersect(AngleBisector(B,A,E),AngleBisector(A,E,D))
F=Intersect(Reflect(Line(D,E),Line(D,I_a)),Line(A,B))
Restrict(D,DF+CE==FE+CD)
Restrict(E,BF+DE==FE+BD)
p=DF+CE-FE-CD
q=BF+DE-FE-BD
r=AE+DF-ED-AF`

test('the inscribed triangle solves with independent D/E restrictions throughout a sustained vertex drag', () => {
  const document = createDocument(triangleSource)
  const before = document.snapshot()
  const drag = document.beginPointMove(1)
  for (let i = 0; i < 200; i++) {
    assert.ok(drag.move({ x: -3.659 + 0.3 * Math.sin(i / 30), y: 3.488 + 0.2 * Math.cos(i / 30) }))
    assert.deepEqual(document.result.errors, [])
    for (const name of ['p', 'q', 'r']) assert.ok(Math.abs(document.result.variables.get(name).value) < 1e-8)
    const d = point(document, 'D'), e = point(document, 'E'), f = point(document, 'F')
    assert.ok(Math.abs((e.x - d.x) * (f.y - d.y) - (e.y - d.y) * (f.x - d.x)) > 1)
  }
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
})

const incircleSource = `A=(-3.282,5.41)
B=(-6.244,-3.36)
C=(7.076,-3.179)
c,a,b,t=Polygon(A,B,C)
K=Point(Segment(B,C))
L=Point(Segment(B,C))
w_1=Incircle(A,B,K)
w_2=Incircle(A,B,L)
w_3=Incircle(A,K,C)
w_4=Incircle(A,L,C)
Restrict(K,IsTangent(w_1,w_2))
Restrict(L,IsTangent(w_3,w_4)&&IsDistinct(K,L))`

function checkIncircleContacts(document) {
  const k = point(document, 'K'), l = point(document, 'L')
  assert.ok(Math.hypot(k.x - l.x, k.y - l.y) > 1e-6)
  for (const [first, second] of [['w_1', 'w_2'], ['w_3', 'w_4']]) {
    const a = document.result.variables.get(first).parameterization
    const b = document.result.variables.get(second).parameterization
    assert.ok(a.l > 0 && b.l > 0)
    // Check the actual external contacts, independently of the solving residual.
    const distance = Math.hypot(a.focus.x - b.focus.x, a.focus.y - b.focus.y)
    assert.ok(Math.abs(distance - a.l - b.l) < 1e-8 * Math.max(distance, a.l, b.l))
  }
  for (const row of [5, 6]) {
    const parameter = document.result.pointInputs.get(row).parameters.find(p => p.kind === 'line')
    assert.ok(parameter.value > 0 && parameter.value < 1)
  }
}

test('the reported paired-incircle restrictions stay distinct through sustained vertex dragging and restore', () => {
  const document = createDocument(incircleSource)
  checkIncircleContacts(document)
  const before = document.snapshot(), drag = document.beginPointMove(1)
  for (let i = 0; i < 600; i++) {
    assert.ok(drag.move({ x: -3.282 + 12 * Math.sin(i / 30), y: 5.41 + 8 * Math.cos(i / 37) }))
    checkIncircleContacts(document)
  }
  const after = document.snapshot()
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
  const restored = createDocument()
  restored.restore(after)
  checkIncircleContacts(restored)
  assert.deepEqual(restored.snapshot(), after)
})

test('paired incircle restrictions recover from large moves, coincident inputs, and undefined triangles', () => {
  const document = createDocument(incircleSource)
  const before = document.snapshot()
  const coincident = before.named.get('K')
  // Reproduce cached inputs attracted toward the excluded coincident solution.
  document.restore({ ...before, named: new Map([...before.named, ['L', coincident]]),
    byLine: new Map([...before.byLine, [6, coincident]]) })
  checkIncircleContacts(document)
  const drag = document.beginPointMove(1)
  for (const p of [{ x: 0, y: 18 }, { x: 13.52, y: -18 }, { x: 0, y: 10 }, { x: -3.282, y: 5.41 }]) {
    assert.ok(drag.move(p))
    checkIncircleContacts(document)
  }
  const saved = document.snapshot()
  assert.ok(drag.move({ x: -6.244, y: -3.36 }))
  // Undefined triangles report errors without moving unmentioned vertices.
  assert.ok(document.result.errors.length)
  near(document.result.variables.get('A').point, { x: -6.244, y: -3.36 })
  assert.deepEqual(document.snapshot().named.get('B'), saved.named.get('B'))
  assert.ok(drag.move({ x: -3.282, y: 5.41 }))
  checkIncircleContacts(document)
})

test('joint search bounds include failed trials, finite differences, and fallback seeds', () => {
  for (const dimensions of [2, jointDimensionLimit]) {
    for (const condition of [() => undefined, () => [{ value: 1, relation: 'equal' }],
      x => [{ value: x.reduce((sum, v) => sum + v * v, 1), relation: 'equal' }]]) {
      let calls = 0
      const result = jointProjection(dimensions, x => {
        calls++
        const residuals = condition(x)
        return residuals && { residuals, value: x }
      }, Array(dimensions).fill(0))
      assert.equal(result, undefined)
      assert.ok(calls <= jointEvaluationLimit, `${calls} calls exceed the joint budget`)
    }
  }
  let calls = 0
  const result = jointProjection(jointDimensionLimit + 1, () => { calls++; return undefined }, [])
  assert.equal(result, undefined)
  assert.equal(calls, 0)
})

test('oversized components fail locally with an explicit limit and leave unrelated restrictions working', () => {
  const document = createDocument(Array.from({ length: 9 }, (_, i) => `P_${i}=Point()`).join('\n') + '\n' +
    Array.from({ length: 9 }, (_, i) => `Restrict(P_${i},P_${i}.x==P_${(i + 1) % 9}.x)`).join('\n') +
    '\nZ=Point()\nRestrict(Z,Z.x==3)')
  assert.equal(document.result.errors.length, 9)
  for (const error of document.result.errors) assert.match(error.message, /at most 8/)
  near(document.result.variables.get('Z').point, { x: 3, y: 0 })
  const conditions = Array.from({ length: jointResidualLimit }, () => 'P.x==Q.x').join(' && ')
  const tooMany = createDocument(`P=Point()\nQ=Point()\nRestrict(P,${conditions})\nRestrict(Q,Q.x==P.x)`)
  assert.equal(tooMany.result.errors.length, 2)
  for (const error of tooMany.result.errors) assert.match(error.message, /64 conditions/)
})

test('a feasible retained root does not prevent searching for a closer root across an undefined target', () => {
  const found = jointProjection(1, ([x]) => Math.abs(x) < 0.3 ? undefined : {
    residuals: [{ value: (x - 1) * (x - 0.6), relation: 'equal' }], value: x,
  }, [1])
  assert.ok(Math.abs(found - 0.6) < 1e-7, `retained the distant root at ${found}`)
})

test('live continuation has a small fixed budget and never launches distant fallback seeds', async () => {
  const { jointContinuationEvaluationLimit } = await import(moduleUrl('src/geometry/joint-projection.ts'))
  const coordinates = []
  const found = jointProjection(4, x => {
    coordinates.push([...x])
    return { residuals: [{ value: 1, relation: 'equal' }], value: x }
  }, [0, 0, 0, 0], [], [], undefined, true)
  assert.equal(found, undefined)
  assert.ok(coordinates.length <= jointContinuationEvaluationLimit)
  assert.ok(jointContinuationEvaluationLimit <= 96)
  assert.ok(coordinates.every(x => Math.hypot(...x) < 1e-4), 'a flat derivative launched a global search')
})

test('pointer jitter retains an isolated coupled result and a longer drag can change roots', () => {
  const document = createDocument(`P=Point(Line((0,0),(1,0)))
Q=Point(Line((0,1),(1,1)))
Restrict(P,P.x^2==1 && P.x<=Q.x)
Restrict(Q,Q.x==P.x+1)`)
  assert.deepEqual(document.result.errors, [])
  const before = document.snapshot(), initial = document.result
  const start = point(document, 'P')
  const drag = document.beginPointMove(1)
  for (const dx of [0.05, -0.05, 0.025]) {
    assert.ok(drag.move({ x: start.x + dx, y: 0.025 }))
    assert.equal(document.result, initial)
  }
  assert.ok(drag.move({ x: -start.x, y: 0 }))
  near(point(document, 'P'), { x: -start.x, y: 0 })
  near(point(document, 'Q'), { x: 1 - start.x, y: 1 })
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
})

const orderedIncircleSource = `A = (-2.799,2.348)
B = (-4.866,-2.383)
C = (3.564,-2.528)
c, a, b, t = Polygon(A, B, C)
K=Point(Segment(B,C))
L=Point(Segment(B,C))
Restrict(K,IsOn(K,Segment(B,L)))
Segment(A,K)
Segment(A,L)
u_1 = Incircle(A,B,K)
v_1 = Incircle(A,B,L)
u_2 = Incircle(A,K,C)
v_2 = Incircle(A,L,C)
Restrict(K,IsTangent(u_1,v_1))
Restrict(L,IsTangent(u_2,v_2))
P = Intersect(u_1, v_1, 1)
Q = Intersect(u_2, v_2, 1)
D = Incenter(A, B, C)
DP==DQ`

function checkOrderedIncircleDiagram(document) {
  assert.deepEqual(document.result.errors, [])
  for (const [first, second, name] of [['u_1', 'v_1', 'P'], ['u_2', 'v_2', 'Q']]) {
    const a = document.result.variables.get(first), b = document.result.variables.get(second)
    const hits = document.result.intersections(a, b)
    assert.equal(hits.items.length, 1, `${name} should be a single tangent contact`)
    const contact = point(document, name)
    for (const circle of [a, b]) {
      const { focus, l } = circle.parameterization
      assert.ok(Math.abs(Math.hypot(contact.x - focus.x, contact.y - focus.y) - l) < 1e-10 * l)
    }
  }
  const p = point(document, 'P'), q = point(document, 'Q'), d = point(document, 'D')
  assert.ok(Math.abs(Math.hypot(p.x - d.x, p.y - d.y) - Math.hypot(q.x - d.x, q.y - d.y)) < 1e-9)
  const k = document.result.pointInputs.get(5).parameters.find(p => p.kind === 'line').value
  const l = document.result.pointInputs.get(6).parameters.find(p => p.kind === 'line').value
  assert.ok(k >= 0 && k <= l + 1e-10 && l <= 1)
}

test('the reported ordered incircle diagram keeps P, Q and DP==DQ through moves, rollback and reload', () => {
  const document = createDocument(orderedIncircleSource)
  checkOrderedIncircleDiagram(document)
  const before = document.snapshot(), drag = document.beginPointMove(1)
  // This ninth move previously made Q disappear despite a ~3e-14 tangency residual.
  for (let i = 0; i <= 8; i++) {
    assert.ok(drag.move({ x: -2.799 + 12 * Math.sin(i / 30), y: 2.348 + 8 * Math.cos(i / 37) }))
    checkOrderedIncircleDiagram(document)
  }
  for (let i = 0; i < 600; i++) {
    assert.ok(drag.move({ x: -2.799 + 12 * Math.sin(i / 30), y: 10 + 5 * Math.cos(i / 37) }))
    checkOrderedIncircleDiagram(document)
  }
  const after = document.snapshot()
  const restored = createDocument()
  restored.restore(after)
  checkOrderedIncircleDiagram(restored)
  assert.deepEqual(restored.snapshot(), after)
  restored.updateSource(restored.source + '\nn=42')
  checkOrderedIncircleDiagram(restored)
  for (const step of restored.prepareRestrictions()) void step
  checkOrderedIncircleDiagram(restored)
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
  checkOrderedIncircleDiagram(document)
  const history = createHistory(before)
  history.record(after)
  document.restore(history.step(-1))
  checkOrderedIncircleDiagram(document)
  document.restore(history.step(1))
  checkOrderedIncircleDiagram(document)
})


test('saved K/L inputs whose solves stop within tolerance still produce both incircle contacts', () => {
  const before = createDocument(orderedIncircleSource).snapshot()
  for (const [k, l] of [[0.2,0.125], [0.3,0.25], [0.4,0.375], [0.9,0.875]]) {
    const input = value => ({x:0,y:0,parameters:[{kind:'line',value}]})
    const a = input(k), b = input(l), document = createDocument()
    document.restore({...before, named:new Map([...before.named,['K',a],['L',b]]),
      byLine:new Map([...before.byLine,[5,a],[6,b]])})
    assert.deepEqual(document.result.errors,[])
    for (const name of ['P','Q']) assert.equal(document.result.variables.get(name).kind,'point')
    for (const [a,b] of [['u_1','v_1'],['u_2','v_2']]) {
      assert.equal(document.result.intersections(document.result.variables.get(a),document.result.variables.get(b)).items.length,1)
    }
    const p = point(document,'P'), q = point(document,'Q'), d = point(document,'D')
    assert.ok(Math.abs(Math.hypot(p.x-d.x,p.y-d.y)-Math.hypot(q.x-d.x,q.y-d.y)) < 1e-8)
    assert.equal(document.source.split('\n').slice(0,3).join('\n'), orderedIncircleSource.split('\n').slice(0,3).join('\n'))
  }
})
