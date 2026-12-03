/* Idle jobs yield to input, stop finitely, and cannot outlive their owner. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createIdlePreparation } = await import(moduleUrl('src/idle-preparation.ts'))

function fixture(t, prepare, native = true) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const host = Object.assign(new EventTarget(), { hidden: false })
  const callbacks = new Map()
  let id = 0, owner = {}, blocked = false
  const window = new EventTarget()
  if (native) Object.assign(window, {
    requestIdleCallback(callback) { callbacks.set(++id, callback); return id },
    cancelIdleCallback(id) { callbacks.delete(id) },
  })
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: window })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else delete globalThis.window
  })
  const job = createIdlePreparation(host, () => owner, prepare, () => blocked)
  t.after(() => job.dispose())
  const emit = (type, properties = {}) => host.dispatchEvent(Object.assign(new Event(type), properties))
  return { job, host, callbacks, emit,
    change() { owner = {} }, block(value) { blocked = value },
    quiet() { t.mock.timers.tick(250) },
    step(remaining = 50) {
      const [key, callback] = callbacks.entries().next().value
      callbacks.delete(key)
      callback({ timeRemaining: () => remaining })
    },
  }
}

test('idle preparation debounces, runs one step at a time, and stops after warming each result', t => {
  let starts = 0, trials = 0, closed = 0
  const f = fixture(t, function* () {
    starts++
    try { for (let i = 0; i < 3; i++) { trials++; yield } }
    finally { closed++ }
  })
  f.job.schedule()
  t.mock.timers.tick(249)
  assert.equal(f.callbacks.size, 0)
  t.mock.timers.tick(1)
  assert.equal(trials, 0)
  f.step(0)
  assert.equal(trials, 0)
  f.step()
  assert.equal(trials, 1)
  while (f.callbacks.size) f.step()
  assert.equal(trials, 3)
  assert.equal(closed, 1)
  f.job.schedule(); f.quiet()
  assert.equal(f.callbacks.size, 0)
  assert.equal(starts, 1)
  f.change(); f.job.schedule(); f.quiet(); f.step()
  assert.equal(starts, 2)
})

test('pointer holds, typing, visibility, and disposal cancel unfinished work and ignore stale callbacks', t => {
  let trials = 0, closed = 0
  const f = fixture(t, function* () {
    try { while (true) { trials++; yield } }
    finally { closed++ }
  })
  f.job.schedule(); f.quiet(); f.step()
  const stale = [...f.callbacks.values()][0]
  f.emit('pointerdown', { pointerId: 7 })
  assert.equal(closed, 1)
  assert.equal(f.callbacks.size, 0)
  f.emit('pointermove'); f.quiet()
  assert.equal(f.callbacks.size, 0)
  f.emit('pointerup', { pointerId: 7 }); f.quiet()
  stale({ timeRemaining: () => 50 })
  assert.equal(trials, 1)
  f.step()
  assert.equal(trials, 2)
  f.emit('keydown'); f.quiet(); f.step()
  assert.equal(trials, 3)
  f.host.hidden = true; f.emit('visibilitychange'); f.quiet()
  assert.equal(f.callbacks.size, 0)
  f.host.hidden = false; f.emit('visibilitychange'); f.quiet(); f.step()
  assert.equal(trials, 4)
  f.job.dispose()
  f.emit('input'); f.quiet()
  assert.equal(f.callbacks.size, 0)
  assert.equal(closed, 4)
})

test('idle jobs have a finite step budget, including callbacks with no idle time', t => {
  let steps = 0
  const f = fixture(t, function* () { while (true) { steps++; yield } })
  f.job.schedule(); f.quiet()
  let callbacks = 0
  while (f.callbacks.size) { f.step(callbacks++ % 2 ? 0 : 50); assert.ok(callbacks <= 161) }
  assert.ok(steps <= 160)
  f.job.schedule(); f.quiet()
  assert.equal(f.callbacks.size, 0)
})

test('the total active-time budget stops expensive preparation after the current step', t => {
  let now = 0, steps = 0
  t.mock.method(performance, 'now', () => now)
  const f = fixture(t, function* () { while (true) { steps++; now += 40; yield } })
  f.job.schedule(); f.quiet(); f.step()
  assert.equal(steps, 1)
  assert.equal(f.callbacks.size, 0)
})

test('timer fallback yields between steps and releases its timer on cancellation', t => {
  let steps = 0
  const f = fixture(t, function* () { while (true) { steps++; yield } }, false)
  f.job.schedule(); f.quiet()
  t.mock.timers.tick(16)
  assert.equal(steps, 1)
  f.job.cancel()
  t.mock.timers.tick(10000)
  assert.equal(steps, 1)
})
