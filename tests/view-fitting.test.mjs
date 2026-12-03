/* Configuration framing fits each diagram independently of the previous zoom. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { viewContainingPoints, toScreen } = await import(moduleUrl('src/canvas/view.ts'))

const initial = { center: { x: 10, y: 20 }, scale: 60 }
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

test('switching large to small and back refits in both directions with canvas padding', () => {
  const large = [{ x: -100, y: -50 }, { x: 100, y: 50 }]
  const small = [{ x: -1, y: -1 }, { x: 1, y: 1 }]
  const wide = viewContainingPoints(large, initial, 800, 600)
  const close = viewContainingPoints(small, wide, 800, 600)
  assert.ok(wide.scale < initial.scale)
  assert.ok(close.scale > initial.scale)
  assert.deepEqual(viewContainingPoints(large, close, 800, 600), wide)
  assert.deepEqual(viewContainingPoints(small, initial, 800, 600), close)
  for (const [points, state] of [[large, wide], [small, close]]) {
    for (const point of points) {
      const p = toScreen(point, { ...state, width: 800, height: 600 })
      assert.ok(p.x >= 40 && p.x <= 760)
      assert.ok(p.y >= 40 && p.y <= 560)
    }
  }
})

test('horizontal, vertical and sub-unit figures use their real extent and the canvas dimensions', () => {
  const horizontal = viewContainingPoints([{ x: 0, y: 2 }, { x: 10, y: 2 }], initial, 800, 600)
  const vertical = viewContainingPoints([{ x: 2, y: 0 }, { x: 2, y: 10 }], initial, 800, 600)
  near(horizontal.scale, 72)
  near(vertical.scale, 52)
  const tiny = viewContainingPoints([{ x: 0, y: 0 }, { x: 0.01, y: 0.01 }], initial, 800, 600)
  near(tiny.scale, 52000)
  const narrow = viewContainingPoints([{ x: 0, y: 0 }, { x: 2, y: 1 }], initial, 320, 200)
  near(narrow.scale, 120)
})

test('a coincident figure keeps its existing zoom, and an empty diagram keeps its view', () => {
  const point = { x: -5, y: 7 }
  assert.deepEqual(viewContainingPoints([point, point], initial, 800, 600), { center: point, scale: 60 })
  assert.deepEqual(viewContainingPoints([], initial, 800, 600), initial)
  const limited = viewContainingPoints([{ x: 0, y: 0 }, { x: 1e-10, y: 0 }], initial, 800, 600)
  assert.equal(limited.scale, 100000)
})
