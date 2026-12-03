/* Thumbnail framing includes bounded geometry without letting infinite curves set its extent. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { finiteBounds } = await import(moduleUrl('src/geometry/finite-bounds.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

const geometry = source => createDocument(source).result.graphs[0].equation

test('finite bounds include standalone segments, regions, points, and offscreen circles', () => {
  for (const [source, expected] of [
    ['(300,-200)', { left: 300, right: 300, bottom: -200, top: -200 }],
    ['Segment((300,-200),(310,-180))', { left: 300, right: 310, bottom: -200, top: -180 }],
    ['Segment((310,-180),(300,-200))', { left: 300, right: 310, bottom: -200, top: -180 }],
    ['Region((300,-200),(310,-180),(305,-190))', { left: 300, right: 310, bottom: -200, top: -180 }],
    ['Circle((300,-200),5)', { left: 295, right: 305, bottom: -205, top: -195 }],
    ['Circle((300,-200),0)', { left: 300, right: 300, bottom: -200, top: -200 }],
  ]) assert.deepEqual(finiteBounds(geometry(source)), expected, source)
})

test('rotated ellipse bounds enclose the whole curve and touch its coordinate extrema', () => {
  const bounds = finiteBounds(geometry('Graph("5*x^2+6*x*y+5*y^2=16")'))
  const radius = Math.sqrt(5)
  for (const [key, expected] of [['left', -radius], ['right', radius], ['bottom', -radius], ['top', radius]]) {
    assert.ok(Math.abs(bounds[key] - expected) < 1e-12, key)
  }
})

test('arc bounds include interior extrema without framing the whole supporting circle', () => {
  const conic = { a: 1, b: 0, c: 1, d: 0, e: 0, f: -4 }
  for (const arc of [
    { center: { x: 0, y: 0 }, radius: 2, start: Math.PI / 4, sweep: Math.PI / 2 },
    { center: { x: 0, y: 0 }, radius: 2, start: 3 * Math.PI / 4, sweep: -Math.PI / 2 },
  ]) {
    const bounds = finiteBounds({ kind: 'conic', conic, arc })
    assert.ok(Math.abs(bounds.left + Math.SQRT2) < 1e-12)
    assert.ok(Math.abs(bounds.right - Math.SQRT2) < 1e-12)
    assert.ok(Math.abs(bounds.bottom - Math.SQRT2) < 1e-12)
    assert.equal(bounds.top, 2)
  }
})

test('infinite, empty, and invalid geometry does not distort finite framing', () => {
  for (const source of ['Line((0,0),(1,1))', 'Ray((0,0),(1,1))', 'Graph("y=x^2")',
    'Graph("x^2-y^2=1")', 'Graph("x^2-y^2=0")', 'Graph("x^2=1")', 'Graph("x^2+y^2=-1")']) {
    assert.equal(finiteBounds(geometry(source)), undefined, source)
  }
  assert.equal(finiteBounds({ kind: 'point', point: { x: Infinity, y: 0 } }), undefined)
  assert.equal(finiteBounds({ kind: 'line', line: { a: 0, b: 1, c: 0 }, inequality: { axis: 'x', min: 2, max: 1 } }), undefined)
})
