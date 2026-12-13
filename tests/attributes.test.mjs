/* Tests appearance persistence and deletion independently of the DOM and evaluation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))

function appearance(source, objects) {
  const store = createAttributeStore()
  store.resolve(objects)
  return {
    store,
    change(row, patch) { return store.update(row, { ...store.rows.get(row), ...patch }) },
    edit(next, objects, range) {
      store.reconcile(source, next, range)
      source = next
      store.resolve(objects)
    },
  }
}

const point = (name, row = 1) => ({ row, name, kind: 'point' })
const curve = (name, row = 1) => ({ row, name, kind: 'curve' })
const slider = (name, row = 1) => ({ row, name, kind: 'slider' })

test('caption precision survives family changes and snapshots without applying to other objects', () => {
  const angle = { row: 1, name: 'a', kind: 'angle' }
  const { store, change, edit } = appearance('a=Angle(A,B,C)', [angle])
  change(1, { decimalPlaces: 5 })
  const saved = store.snapshot()
  edit('a=Point()', [point('a')])
  assert.equal(store.rows.get(1).decimalPlaces, undefined)
  change(1, { decimalPlaces: 2, color: '#c74440' })
  edit('a=Distance(A,B)', [{ ...angle, kind: 'measurement' }])
  assert.equal(store.rows.get(1).decimalPlaces, 5)
  change(1, { decimalPlaces: undefined })
  assert.equal(store.rows.get(1).decimalPlaces, undefined)
  store.restore(saved)
  store.resolve([angle])
  assert.equal(store.rows.get(1).decimalPlaces, 5)
})

test('equality marks survive snapshots and stay dormant through unrelated object families', () => {
  const segment = { ...curve('s'), segment: true }
  const { store, change, edit } = appearance('s=Segment(A,B)', [segment])
  change(1, { markerStyle: 'crosses', markerCount: 3, markerSize: 16 })
  const saved = store.snapshot()
  edit('s=Line(A,B)', [curve('s')])
  assert.equal(store.rows.get(1).markerStyle, undefined)
  change(1, { markerStyle: 'ticks', markerCount: 1, color: '#c74440' })
  edit('s=Segment(A,B)', [segment])
  assert.equal(store.rows.get(1).markerStyle, 'crosses')
  assert.equal(store.rows.get(1).markerCount, 3)
  assert.equal(store.rows.get(1).markerSize, 16)
  store.restore(saved)
  store.resolve([segment])
  assert.equal(store.rows.get(1).markerStyle, 'crosses')
  assert.equal(store.rows.get(1).color, defaultAttributes.color)
})

test('legacy opacity-only appearance preserves shading and initializes unshaded shapes with ready opacity', () => {
  for (const [opacity, style, expectedOpacity] of [[0, 'none', 0.2], [0.65, 'boundary', 0.65]]) {
    const store = createAttributeStore()
    const value = { hidden: false, color: '#333333', opacity }
    store.restore({ named: new Map([['c', value]]), byLine: new Map([[1, value]]) })
    store.resolve([{ row: 1, name: 'c', kind: 'curve', conic: true }])
    assert.equal(store.rows.get(1).fillStyle, 'solid')
    assert.equal(store.rows.get(1).fillColor, style)
    assert.equal(store.rows.get(1).opacity, expectedOpacity)
  }
})

test('independent region color and fill settings survive snapshots and object family changes', () => {
  const conic = { ...curve('c'), conic: true }
  const { store, change, edit } = appearance('c=Circle((0,0),2)', [conic])
  change(1, { fillColor: '#3565b0', fillStyle: 'dotted', opacity: 0.4 })
  const saved = store.snapshot()
  edit('c=Point()', [point('c')])
  change(1, { color: '#c74440' })
  edit('c=Circle((0,0),2)', [conic])
  assert.equal(store.rows.get(1).fillColor, '#3565b0')
  assert.equal(store.rows.get(1).fillStyle, 'dotted')
  assert.equal(store.rows.get(1).color, '#c74440')
  store.restore(saved)
  store.resolve([conic])
  assert.equal(store.rows.get(1).fillColor, '#3565b0')
  assert.equal(store.rows.get(1).color, '#333333')
})

test('older None fills migrate to blank color without altering shaded fills or boundary links', () => {
  for (const [previous, color, style] of [
    [{ fillStyle: 'none', opacity: 0.4, fillColor: '#3565b0' }, 'none', 'solid'],
    [{ fillStyle: 'striped', opacity: 0.4 }, 'boundary', 'striped'],
    [{ fillStyle: 'dotted', opacity: 0.4, fillColor: '#3565b0' }, '#3565b0', 'dotted'],
  ]) {
    const store = createAttributeStore()
    const value = { hidden: false, color: '#333333', ...previous }
    store.restore({ named: new Map([['c', value]]), byLine: new Map([[1, value]]) })
    store.resolve([{ row: 1, name: 'c', kind: 'curve', conic: true }])
    assert.equal(store.rows.get(1).fillColor, color)
    assert.equal(store.rows.get(1).fillStyle, style)
    assert.equal(store.rows.get(1).opacity, 0.4)
  }
})

test('angle display persists by name and snapshot while staying dormant on other object types', () => {
  const angle = { row: 1, name: 'a', kind: 'angle' }
  const { store, change, edit } = appearance('a=Angle(A,B,C)', [angle])
  change(1, { angleDisplay: 'directional' })
  const saved = store.snapshot()
  edit('a=Point()', [point('a')])
  assert.equal(store.rows.get(1).angleDisplay, undefined)
  change(1, { color: '#c74440', angleDisplay: 'smaller' })
  edit('a=DirectedAngle(A,B,C)', [angle])
  assert.equal(store.rows.get(1).angleDisplay, 'directional')
  change(1, { angleDisplay: 'smaller' })
  store.restore(saved)
  store.resolve([angle])
  assert.equal(store.rows.get(1).angleDisplay, 'directional')
})

test('line extent endpoints follow anonymous rows and snapshots without attaching to replacement points', () => {
  const source = 'n=1\ng=Graph("y=0")\nPoint(g)\nPoint(g)'
  const line = row => ({ ...curve('g', row), line: true })
  const { store, change, edit } = appearance(source, [line(2), point(undefined, 3), point(undefined, 4)])
  change(2, { lineExtent: { mode: 'points', from: 'row:3', to: 'row:4' } })
  const original = store.snapshot()
  edit(`x=2\n${source}`, [line(3), point(undefined, 4), point(undefined, 5)], { start: 0, end: 0 })
  assert.deepEqual(store.rows.get(3).lineExtent, { mode: 'points', from: 'row:4', to: 'row:5' })
  store.deleteRows(new Set([1]))
  store.resolve([line(2), point(undefined, 3), point(undefined, 4)])
  assert.deepEqual(store.rows.get(2).lineExtent, { mode: 'points', from: 'row:3', to: 'row:4' })
  store.deleteRows(new Set([3]))
  store.resolve([line(2), point(undefined, 3)])
  assert.deepEqual(store.rows.get(2).lineExtent, { mode: 'points', from: 'row:0', to: 'row:3' })
  store.restore(original)
  store.resolve([line(2), point(undefined, 3), point(undefined, 4)])
  assert.deepEqual(store.rows.get(2).lineExtent, { mode: 'points', from: 'row:3', to: 'row:4' })
})

test('line extent stays dormant through family changes and unrelated batch edits', () => {
  const line = { ...curve('g'), line: true }
  const { store, change } = appearance('g=Line(A,B)', [line])
  change(1, { lineExtent: { mode: 'outermost' } })
  store.resolve([point('g')])
  assert.equal(store.rows.get(1).lineExtent, undefined)
  change(1, { color: '#c74440', lineExtent: { mode: 'screen' } })
  store.resolve([line])
  assert.deepEqual(store.rows.get(1).lineExtent, { mode: 'outermost' })
  assert.equal(change(1, { lineExtent: { mode: 'outermost' } }), false)
})

test('surviving definitions retain attributes across object family changes without mixing dimensions', () => {
  const { store, change, edit } = appearance('C=(0,0)', [point('C')])
  change(1, { color: '#c74440', size: 30, hidden: true, labelVisible: false, label: 'Saved' })
  edit('n=2\n\nC=Line((0,0),(1,1))', [curve('C', 3)])
  assert.deepEqual(store.rows.get(3), {
    ...defaultAttributes, color: '#c74440', hidden: true, labelVisible: false, label: 'Saved',
  })
  change(3, { hidden: false, thickness: 9 })
  edit('C=Slider(0,1)', [slider('C')])
  assert.equal(store.rows.get(1).size, 30)
  assert.equal(store.rows.get(1).thickness, 9)
  change(1, { thickness: 7, size: 22 })
  edit('C=(1,2)', [point('C')])
  assert.equal(store.rows.get(1).size, 22)
  assert.equal(store.rows.get(1).thickness, 2)
  change(1, { color: '#3565b0' })
  edit('C=Circle((0,0),1)', [curve('C')])
  assert.equal(store.rows.get(1).thickness, 7)
  assert.equal(store.rows.get(1).color, '#3565b0')
})

test('surviving line history follows renames, invalid syntax, non-geometry, and inserted/deleted rows', () => {
  const { store, change, edit } = appearance('A=(0,0)', [point('A')])
  change(1, { size: 20, color: '#8055ad', label: 'Retained' })
  edit('=(0,0)', [], { start: 0, end: 1 })
  edit('B=(0,0)', [point('B')], { start: 0, end: 0 })
  assert.equal(store.rows.get(1).label, 'Retained')
  edit('B=7', [], { start: 2, end: 7 })
  edit('C=7', [], { start: 0, end: 1 })
  edit('C=Point(', [], { start: 2, end: 3 })
  edit('n=1\nC=Point(', [], { start: 0, end: 0 })
  edit('n=1\nD=Point(', [], { start: 4, end: 5 })
  edit('D=Point(', [], { start: 0, end: 4 })
  edit('D=Point()', [point('D')], { start: 8, end: 8 })
  assert.equal(store.rows.get(1).label, 'Retained')
  assert.equal(store.rows.get(1).size, 20)
  assert.equal(store.rows.get(1).color, '#8055ad')
})

test('renaming a surviving point keeps its own style and updates the destination name memory', () => {
  const { store, change, edit } = appearance('A=(0,0)\nB=(1,0)', [point('A'), point('B', 2)])
  change(1, { color: '#c74440', size: 12 })
  change(2, { color: '#3565b0', size: 24 })
  edit('B=(1,0)', [point('B')], { start: 0, end: 8 })
  edit('A=(1,0)', [point('A')], { start: 0, end: 1 })
  assert.equal(store.rows.get(1).color, '#3565b0')
  assert.equal(store.rows.get(1).size, 24)
  edit('C=(1,0)', [point('C')], { start: 0, end: 1 })
  assert.equal(store.rows.get(1).color, '#3565b0')
  assert.equal(store.rows.get(1).size, 24)
  edit('', [], { start: 0, end: 7 })
  edit('A=(2,0)\nB=(1,0)', [point('A'), point('B', 2)])
  assert.equal(store.rows.get(1).color, '#3565b0')
  assert.equal(store.rows.get(2).color, '#3565b0')
})

test('clearing or fully replacing a row drops its fallback and keeps appearance by name', () => {
  const { store, change, edit } = appearance('A=(0,0)', [point('A')])
  change(1, { color: '#38834a' })
  edit('B=(0,0)', [point('B')], { start: 0, end: 7 })
  assert.equal(store.rows.get(1).color, defaultAttributes.color)
  change(1, { color: '#bc701b' })
  edit('', [], { start: 0, end: 7 })
  edit('C=(0,0)', [point('C')], { start: 0, end: 0 })
  assert.equal(store.rows.get(1).color, defaultAttributes.color)
  edit('A=(0,0)', [point('A')], { start: 0, end: 7 })
  assert.equal(store.rows.get(1).color, '#38834a')
})

test('anonymous objects follow surviving rows and forget deleted lines', () => {
  const { store, change, edit } = appearance('(0,0)', [point()])
  change(1, { label: 'Anonymous', hidden: true })
  edit('n=1\n(0,0)', [point(undefined, 2)], { start: 0, end: 0 })
  assert.equal(store.rows.get(2).label, 'Anonymous')
  edit('n=1', [], { start: 3, end: 9 })
  edit('n=1\n(0,0)', [point(undefined, 2)], { start: 3, end: 3 })
  assert.equal(store.rows.get(2).label, undefined)
  assert.equal(store.rows.get(2).hidden, false)
})

test('snapshots restore deleted names and hidden line histories without retaining future changes', () => {
  const { store, change, edit } = appearance('A=(0,0)\nB=(1,0)', [point('A'), point('B', 2)])
  change(2, { color: '#8055ad', label: 'Before' })
  const before = store.snapshot()
  change(2, { label: 'After' })
  store.deleteRows(new Set([1]))
  store.resolve([point('B')])
  assert.equal(store.rows.get(1).label, 'After')
  store.restore(before)
  store.resolve([point('A'), point('B', 2)])
  assert.equal(store.rows.get(2).label, 'Before')
  assert.equal(store.rows.get(2).color, '#8055ad')
  edit('', [])
  edit('B=(0,0)', [point('B')])
  assert.equal(store.rows.get(1).label, 'Before')
  store.restore(before)
  store.resolve([point('A'), point('B', 2)])
  assert.equal(store.rows.get(2).label, 'Before')
})

test('canvas deletion shifts anonymous fallback even while its source is invalid', () => {
  const { store, change, edit } = appearance('n=1\n\nPoint()', [point(undefined, 3)])
  change(3, { color: '#c74440', label: 'Moved' })
  edit('n=1\n\nPoint(', [], { start: 11, end: 12 })
  store.deleteRows(new Set([1]))
  store.resolve([])
  store.reconcile('\nPoint(', '\nPoint()', { start: 7, end: 7 })
  store.resolve([point(undefined, 2)])
  assert.equal(store.rows.get(2).label, 'Moved')
  assert.equal(store.rows.get(2).color, '#c74440')
})

test('automatic label visibility follows the object type without becoming a cached choice', () => {
  const { store, change, edit } = appearance('abc=C', [point('abc')])
  change(1, { color: '#c74440', size: 20 })
  edit('abc=Circle(', [])
  edit('abc=Circle(A,B,C)', [curve('abc')])
  assert.equal(store.rows.get(1).labelVisible, false)
  assert.equal(store.rows.get(1).color, '#c74440')
  change(1, { thickness: 6 })
  edit('abc=Point()', [point('abc')])
  assert.equal(store.rows.get(1).labelVisible, true)
  edit('', [])
  edit('n=1\nabc=Line(A,B)', [curve('abc', 2)])
  assert.equal(store.rows.get(2).labelVisible, false)
  assert.equal(store.rows.get(2).thickness, 6)
  edit('abc=Slider(0,1)', [slider('abc')])
  assert.equal(store.rows.get(1).labelVisible, true)
})

test('explicit label visibility survives family changes and snapshots retain automatic defaults', () => {
  const { store, change, edit } = appearance('g=Line(A,B)', [curve('g')])
  const automatic = store.snapshot()
  change(1, { labelVisible: true })
  const explicit = store.snapshot()
  edit('g=Point()', [point('g')])
  change(1, { color: '#38834a' })
  edit('g=Circle(A,B,C)', [curve('g')])
  assert.equal(store.rows.get(1).labelVisible, true)
  store.restore(automatic)
  store.resolve([point('g')])
  assert.equal(store.rows.get(1).labelVisible, true)
  store.resolve([curve('g')])
  assert.equal(store.rows.get(1).labelVisible, false)
  store.restore(explicit)
  store.resolve([curve('g')])
  assert.equal(store.rows.get(1).labelVisible, true)
  change(1, { labelVisible: false })
  store.resolve([slider('g')])
  assert.equal(store.rows.get(1).labelVisible, false)
})

test('full replacement keeps separate styles for different types with the same name', () => {
  const { store, change, edit } = appearance('g=Line(A,B)', [{ ...curve('g'), line: true }])
  change(1, { thickness: 9, lineExtent: { mode: 'outermost' }, label: 'Old', hidden: true })
  edit('g=Point()', [point('g')], { start: 0, end: 11 })
  assert.deepEqual(store.rows.get(1), defaultAttributes)
  change(1, { color: '#c74440', size: 18 })
  edit('g=Line(A,B)', [{ ...curve('g'), line: true }], { start: 0, end: 9 })
  assert.equal(store.rows.get(1).thickness, 9)
  assert.equal(store.rows.get(1).label, 'Old')
  assert.equal(store.rows.get(1).hidden, true)
  assert.equal(store.rows.get(1).lineExtent.mode, 'outermost')
  edit('g=Point()', [point('g')], { start: 0, end: 11 })
  assert.equal(store.rows.get(1).color, '#c74440')
  assert.equal(store.rows.get(1).size, 18)
})

test('deleting an invalid definition keeps its last valid style and preserves surviving rows', () => {
  const { store, change, edit } = appearance('A=Point()\nB=Point()', [point('A'), point('B', 2)])
  change(1, { label: 'Deleted' })
  change(2, { label: 'Surviving' })
  edit('A=Point(\nB=Point()', [point('B', 2)])
  store.deleteRows(new Set([1]))
  store.resolve([point('B')])
  assert.equal(store.rows.get(1).label, 'Surviving')
  store.reconcile('B=Point()', 'B=Point()\nA=Point()')
  store.resolve([point('B'), point('A', 2)])
  assert.equal(store.rows.get(2).label, 'Deleted')
})
