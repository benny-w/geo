/*
 * Tests point picking across zoom and display densities.
 * The test callback verifies CSS-pixel tolerance, definition priority, and Canvas
 * context restoration; contains no additional helper functions.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))

test('point picking stays in CSS pixels across zoom and DPR and restores the context', () => {
  const point = { x: 2, y: -3 }
  const geometries = [
    { kind: 'line', line: { a: 0, b: 1, c: -3 } },
    { kind: 'point', point },
    { kind: 'point', point: { x: 20, y: 20 } },
    { kind: 'point', point },
  ]
  for (const scale of [0.01, 60, 100_000]) for (const dpr of [1, 2, 3]) {
    const view = { center: point, scale, width: 800, height: 600 }
    const screen = toScreen(point, view)
    const calls = []
    let circle
    const ctx = {
      canvas: { width: 800 * dpr, height: 600 * dpr },
      save() { calls.push('save') },
      restore() { calls.push('restore') },
      setTransform(...args) { calls.push(args) },
      beginPath() {}, moveTo() {}, lineTo() {}, setLineDash() {},
      arc(x, y, radius) { circle = { x, y, radius } },
      isPointInPath(x, y) { return Math.hypot(x - circle.x, y - circle.y) <= circle.radius },
      isPointInStroke() { calls.push('curve'); return true },
    }
    // At low zoom distant world points may overlap, so test the two aliases alone.
    const equations = [geometries[0], geometries[1], geometries[3]]
    assert.deepEqual(hitTestEquations(ctx, view, equations, { x: screen.x + 15.9, y: screen.y }), [2])
    assert.ok(!calls.includes('curve'))
    assert.deepEqual(calls[1], [1, 0, 0, 1, 0, 0])
    assert.equal(calls.at(-1), 'restore')
    assert.deepEqual(hitTestEquations(ctx, view, equations, { x: screen.x + 15.9, y: screen.y },
      undefined, false, index => index === 1), [1], 'draggable priority uses the same CSS-pixel tolerance')
    assert.equal(calls.at(-1), 'restore')
    assert.deepEqual(hitTestEquations(ctx, view, equations, { x: screen.x + 16.1, y: screen.y }), [0])
    assert.equal(calls.at(-1), 'restore')
    ctx.isPointInStroke = () => false
    assert.deepEqual(hitTestEquations(ctx, view, equations, { x: screen.x + 100, y: screen.y }), [])
  }
})
