/* Configuration framing fits each diagram independently of the previous zoom. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { viewContainingPoints, viewRevealingPoint, toScreen, toWorld } = await import(moduleUrl('src/canvas/view.ts'))

const initial = { center: { x: 10, y: 20 }, scale: 60 }
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

test('revealing a point keeps the full rotated frame and reaches very distant points at the zoom limit', () => {
  const view = { ...initial, rotation: Math.PI / 5, width: 800, height: 600 }
  const target = { x: 470, y: -150 }
  const next = { ...view, ...viewRevealingPoint(target, view) }
  near(next.rotation, view.rotation)
  near(toScreen(toWorld(target, view), next).y, 16)
  for (const x of [0, view.width]) for (const y of [0, view.height]) {
    const corner = toScreen(toWorld({ x, y }, view), next)
    assert.ok(corner.x >= -1e-8 && corner.x <= view.width + 1e-8)
    assert.ok(corner.y >= -1e-8 && corner.y <= view.height + 1e-8)
  }
  const far = { x: -1e9, y: 300 }
  const limited = { ...view, ...viewRevealingPoint(far, view) }
  near(limited.scale, 0.01)
  near(toScreen(toWorld(far, view), limited).x, 16)
})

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

test('fitting a rotated view keeps every extent inside the screen padding', () => {
  const points = [{ x: -20, y: -2 }, { x: 20, y: -2 }, { x: -20, y: 2 }, { x: 20, y: 2 }]
  const state = viewContainingPoints(points, { ...initial, rotation: Math.PI / 3 }, 800, 600)
  for (const point of points) {
    const screen = toScreen(point, { ...state, width: 800, height: 600 })
    assert.ok(screen.x >= 40 - 1e-8 && screen.x <= 760 + 1e-8)
    assert.ok(screen.y >= 40 - 1e-8 && screen.y <= 560 + 1e-8)
  }
})

test('Fit all includes a circle extent, images and infinite curves while ignoring hidden objects', async () => {
  const { framingPoints } = await import(moduleUrl('src/canvas/view-fitting.ts'))
  const points = framingPoints([
    { equation: { kind: 'conic', conic: { a: 1, b: 0, c: 1, d: -200, e: 0, f: 9900 } } },
    { equation: { kind: 'point', point: { x: 1e9, y: 1e9 } }, attributes: { hidden: true } },
    { equation: { kind: 'line', line: { a: 1, b: 0, c: 100 } },
      parameterization: { kind: 'line', origin: { x: -100, y: 0 }, direction: { x: 0, y: 1 } } },
  ], [{ center: { x: 0, y: -50 }, width: 20, height: 10 }])
  const state = viewContainingPoints(points, initial, 800, 600)
  for (const point of [{ x: 110, y: 0 }, { x: 100, y: 10 }, { x: -100, y: 0 }, { x: -10, y: -55 }]) {
    const screen = toScreen(point, { ...state, width: 800, height: 600 })
    assert.ok(screen.x >= 40 - 1e-8 && screen.x <= 760 + 1e-8)
    assert.ok(screen.y >= 40 - 1e-8 && screen.y <= 560 + 1e-8)
  }
  assert.ok(state.scale > 1)
})

test('rotated arc and ellipse paths use the same view orientation as their points', async () => {
  const { traceCurve } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
  const view = { ...initial, width: 800, height: 600, rotation: Math.PI / 3 }
  const calls = [], ctx = { beginPath() {}, arc: (...args) => calls.push(args), ellipse: (...args) => calls.push(args) }
  traceCurve(ctx, view, { kind: 'arc', center: { x: 0, y: 0 }, radius: 3, start: 0.2, sweep: 0.8 })
  near(calls[0][3], -0.2 - view.rotation)
  near(calls[0][4], -1 - view.rotation)
  traceCurve(ctx, view, { kind: 'ellipse', center: { x: 0, y: 0 }, rx: 4, ry: 2, angle: 0.7 })
  near(calls[1][4], -0.7 - view.rotation)
})

test('rectangle selection follows rotated points, segments, and polygon interiors', async () => {
  const { hitTestRectangle } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600, rotation: Math.PI / 2 }
  const objects = [
    { kind: 'point', point: { x: 1, y: 0 } },
    { kind: 'point', point: { x: -1, y: 0 } },
    { kind: 'line', line: { a: 0, b: 1, c: 0 }, inequality: { axis: 'x', min: 0, max: 2 } },
    { kind: 'region', points: [{ x: 0, y: -1 }, { x: 2, y: -1 }, { x: 2, y: 1 }, { x: 0, y: 1 }] },
  ]
  assert.deepEqual(hitTestRectangle(view, objects, { left: 390, right: 410, top: 230, bottom: 250 }), [0,2,3])
  assert.deepEqual(hitTestRectangle(view, objects, { left: 450, right: 470, top: 350, bottom: 370 }), [])
})
