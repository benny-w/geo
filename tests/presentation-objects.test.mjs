/* Row metadata preserves object capabilities across aliases, traces, and multiple outputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { attributeObject, attributeTargets, rowValue } = await import(moduleUrl('src/presentation/objects.ts'))

function program(rows) {
  const result = runProgram(rows.join('\n'))
  assert.deepEqual(result.errors, [])
  return result
}

test('curve families retain their labels and applicable appearance controls', () => {
  const result = program([
    'Point()', 'Line((0,0),(1,0))', 'Segment((0,0),(1,0))', 'Ray((0,0),(1,0))',
    'Circle((0,0),2)', 'Graph("x^2+4y^2=4")', 'Graph("x^2-y^2=1")', 'Graph("y=x^2")',
    'Arc((1,0),(0,1),(-1,0))', 'Angle((1,0),(0,0),(0,1))',
    'Region((0,0),(1,0),(0,1))',
  ])
  const objects = Array.from({ length: 11 }, (_, i) => attributeObject(result, i + 1))
  assert.deepEqual(objects.map(object => object.type), [
    'Point', 'Line', 'Segment', 'Ray', 'Circle', 'Ellipse', 'Hyperbola', 'Parabola', 'Circle', 'Angle', 'Region',
  ])
  assert.deepEqual(objects.filter(object => object.point).map(object => object.row), [1])
  assert.deepEqual(objects.filter(object => object.size).map(object => object.row), [1])
  assert.deepEqual(objects.filter(object => object.opacity).map(object => object.row), [5, 6, 7, 8, 10, 11])
  assert.deepEqual(objects.filter(object => object.linePoints !== undefined).map(object => object.row), [2])
  assert.equal(objects[9].allowEmptyLabel, true)
  assert.equal(attributeTargets(result).find(target => target.row === 9).conic, false, 'arcs have no fill')
})

test('polygons share one appearance target named after their region output', () => {
  const result = program([
    'a,b,c,t=Polygon((0,0),(2,0),(0,1))',
    'p=Polygon((0,0),(2,0),(0,1))', 'alias=p', 'trail=Trace(p)',
  ])
  assert.equal(result.graphs.length, 16)
  assert.deepEqual(attributeTargets(result).map(({ row, name, kind }) => ({ row, name, kind })), [
    { row: 1, name: 't', kind: 'polygon' }, { row: 2, name: 'p', kind: 'polygon' },
    { row: 3, name: 'alias', kind: 'polygon' }, { row: 4, name: 'trail', kind: 'polygon' },
  ])
  for (const [i, name] of ['t', 'p', 'alias', 'trail'].entries()) {
    const object = attributeObject(result, i + 1)
    assert.equal(object.type, 'Polygon')
    assert.equal(object.defaultLabel, name)
    assert.equal(object.opacity, true)
    assert.equal(object.stroke, true)
  }
})

test('line controls include proven endpoints through aliases without admitting accidental overlap', () => {
  const result = program(['A=(0,0)', 'B=(2,0)', 'g=Line(A,B)', 'h=g', 'X=(1,0)', 'Q=A'])
  for (const row of [3, 4]) {
    assert.deepEqual(attributeObject(result, row).linePoints.map(point => point.reference), ['name:A', 'name:B', 'name:Q'])
  }
})

test('sliders and measurements use their own controls and label defaults', () => {
  const result = program(['s=Slider(0,2)', 'd=Distance((0,0),(3,4))', 'd+1', 'Slider(0,2)'])
  assert.equal(attributeObject(result, 1).defaultLabel, 's=0')
  assert.equal(attributeObject(result, 1).thickness, true)
  assert.equal(attributeObject(result, 4).defaultLabel, '0')
  const distance = attributeObject(result, 2)
  assert.equal(distance.type, 'Distance')
  assert.equal(distance.allowEmptyLabel, true)
  assert.equal(distance.defaultLabel, '')
  assert.equal(distance.size, false)
  assert.equal(distance.thickness, false)
  assert.equal(attributeObject(result, 3), undefined)
  assert.deepEqual(attributeTargets(result).map(target => [target.row, target.kind]), [
    [1, 'slider'], [4, 'slider'], [2, 'measurement'],
  ])
})

test('trace metadata uses its underlying object while scalar, list, and failed rows have no controls', () => {
  const result = runProgram('P=Point()\nq=Trace(P)\n2+3\n[P]\nbad=missing\nindependent=Circle(P,2)')
  assert.deepEqual(result.errors.map(error => error.row), [5])
  assert.equal(rowValue(result, 2), result.variables.get('P'))
  assert.equal(attributeObject(result, 2).type, 'Point')
  for (const row of [3, 4, 5, 99]) assert.equal(attributeObject(result, row), undefined)
  assert.deepEqual(attributeTargets(result).map(target => target.row), [1, 2, 6])
})
