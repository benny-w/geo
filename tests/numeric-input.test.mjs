/* Attribute fields share draft validation without losing accepted values or mutating source. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'

test('dimensions and markers retain invalid drafts, expose invalidity, and recover on commit or valid input', t => {
  const app = attributeApp(t, 's=Segment((0,0),(3,0))')
  app.open(1); app.set('marker-style', 'ticks')
  for (const [name, valid, invalid] of [['thickness','0.25','0.24'], ['marker-count','3','2.5'], ['marker-size','16','25']]) {
    app.set(name, valid, 'input')
    const field = app.field(name)
    field.value = invalid; emit(field, 'input')
    assert.equal(field.value, invalid)
    assert.equal(field.getAttribute('aria-invalid'), 'true', name)
    emit(field, 'change')
    assert.equal(field.value, valid)
    assert.equal(field.getAttribute('aria-invalid'), 'false', name)
    field.value = ''; emit(field, 'input')
    assert.equal(field.getAttribute('aria-invalid'), 'true')
    field.value = valid; emit(field, 'input')
    assert.equal(field.getAttribute('aria-invalid'), 'false')
  }
  assert.equal(app.input.value.trim(), 's=Segment((0,0),(3,0))')
})
