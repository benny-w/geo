/*
 * Tests numeric formatting, cursor coordinates, and source-row result mappings.
 * Test callbacks check rounding/scientific notation, empty lines and offsets, and
 * standalone/assigned values; contains no additional helper functions.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { formatNumber, formatScientific } = await import(moduleUrl('src/utils/format-number.ts'))
const { cursorPosition } = await import(moduleUrl('src/ui/editor/position.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const { formatTagNumber, formatDraggedCoordinate } = await import(moduleUrl('src/utils/rounding.ts'))
const { revealCaret, annotationLeft, scrollFromWheel } = await import(moduleUrl('src/ui/editor/scrolling.ts'))

test('tags follow line endings without moving left of their right-aligned position', () => {
  assert.equal(annotationLeft(80, 300, 120), 173)
  assert.equal(annotationLeft(200, 300, 120), 208)
  assert.equal(annotationLeft(400, 300, 120), 408)
  assert.equal(annotationLeft(-100, 300, 120), 173)
  assert.equal(annotationLeft(80, 300, 20), 273)
})

test('annotation wheel gestures scroll the editor in pixels, lines, and pages', () => {
  const scroller = { scrollLeft: 10, scrollTop: 20, clientHeight: 200 }
  assert.equal(scrollFromWheel(scroller, { deltaX: 5, deltaY: 7, deltaMode: 0, shiftKey: false }), true)
  assert.deepEqual([scroller.scrollLeft, scroller.scrollTop], [15, 27])
  assert.equal(scrollFromWheel(scroller, { deltaX: 0, deltaY: 2, deltaMode: 1, shiftKey: true }), true)
  assert.deepEqual([scroller.scrollLeft, scroller.scrollTop], [63, 27])
  assert.equal(scrollFromWheel(scroller, { deltaX: 0, deltaY: -1, deltaMode: 2, shiftKey: false }), true)
  assert.deepEqual([scroller.scrollLeft, scroller.scrollTop], [63, -173])
  assert.equal(scrollFromWheel(scroller, { deltaX: 0, deltaY: 0, deltaMode: 0, shiftKey: false }), false)
})

test('caret scrolling uses the full textbox and reveals the active end of a selection', t => {
  const style = Object.getOwnPropertyDescriptor(globalThis, 'getComputedStyle')
  Object.defineProperty(globalThis, 'getComputedStyle', { configurable: true, value: () => ({ lineHeight: '24px' }) })
  t.after(() => {
    if (style) Object.defineProperty(globalThis, 'getComputedStyle', style)
    else delete globalThis.getComputedStyle
  })
  let caret = { left: 370, right: 370, height: 18 }
  let top = 240
  let activeOffset
  const text = {}
  const input = { value: 'a'.repeat(20), selectionStart: 10, selectionEnd: 20, selectionDirection: 'forward', ownerDocument: {
    createRange: () => ({
      setStart(node, offset) { assert.equal(node, text); activeOffset = offset },
      collapse() {}, getBoundingClientRect: () => caret,
    }),
  } }
  const size = { firstChild: text, getBoundingClientRect: () => ({ top }) }
  const scroller = { scrollLeft: 10, scrollTop: 20, clientWidth: 300, clientHeight: 200,
    getBoundingClientRect: () => ({ left: 50, top: 20 }) }
  revealCaret(input, scroller, size)
  assert.equal(activeOffset, 20)
  assert.equal(scroller.scrollLeft, 54)
  assert.equal(scroller.scrollTop, 88)
  input.selectionDirection = 'backward'
  caret = { left: 30, right: 30, height: 18 }
  top = 10
  revealCaret(input, scroller, size)
  assert.equal(activeOffset, 10)
  assert.equal(scroller.scrollLeft, 34)
  assert.equal(scroller.scrollTop, 54)
  caret = { left: 290, right: 290, height: 18 }
  top = 100
  revealCaret(input, scroller, size)
  assert.equal(scroller.scrollLeft, 34)
  assert.equal(scroller.scrollTop, 54)
})

test('value tags format points, lines, circles, and general conics', () => {
  for (const [source, expected] of [
    ['(2,-3)', '(2,-3)'],
    ['(1/3,1e7)', '(0.33,1e7)'],
    ['(123.456,0.001234)', '(123.46,0.0012)'],
    ['Line((1,1),(2,2))', 'x-y = 0'],
    ['Line((1,1),(1,2))', 'x = 1'],
    ['Line((1,-2),(2,-2))', 'y = -2'],
    ['Graph("2x+3y=6")', 'x+1.5y = 3'],
    ['Circle((1,1),1)', '(x-1)^2+(y-1)^2 = 1'],
    ['Circle((-2,3),2)', '(x+2)^2+(y-3)^2 = 4'],
    ['Circle((1.2345,-0.012345),1.2345)', '(x-1.23)^2+(y+0.012)^2 = 1.52'],
    ['Circle((0,0),0)', 'x^2+y^2 = 0'],
    ['Circle((1,0),(0,1),(-1,0))', 'x^2+y^2 = 1'],
    ['Circle((0,0),(1,1),(2,2))', 'x-y = 0'],
    ['Graph("y=x^2")', 'x^2-y = 0'],
    ['Graph("4x^2+2xy-y^2+3x-2y=7")', 'x^2+0.5xy-0.25y^2+0.75x-0.5y-1.75 = 0'],
  ]) {
    const result = runProgram(source)
    assert.deepEqual(result.errors, [], source)
    assert.equal(formatValue(result.lineValues.get(1)), expected, source)
  }
})

test('generic number formatting rounds to the requested significant digits', () => {
  for (const [value, label] of [
    [0, '0'], [-0, '0'], [5, '5'], [1 / 3, '0.333333'], [Math.sqrt(2), '1.41421'],
    [123.456789, '123.457'], [0.0001, '0.0001'], [-1e-7, '-1e-7'],
    [1e6, '1e6'], [999999.9, '1e6'], [2 ** 40, '1.09951e12'],
    [Number.MAX_VALUE, '1.79769e308'], [Number.MIN_VALUE, '4.94066e-324'],
  ]) assert.equal(formatNumber(value), label)
  assert.equal(formatScientific(12500), '1.25e4')
  assert.equal(formatScientific(0), '0e0')
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(() => formatNumber(value))
    assert.throws(() => formatScientific(value))
  }
})

test('tag rounding combines six significant digits with decimal and subunit limits', () => {
  for (const [value, label] of [
    [0, '0'], [1 / 3, '0.33'], [Math.sqrt(2), '1.41'],
    [1.234567, '1.23'], [12.34567, '12.35'], [123.4567, '123.46'],
    [1234.567, '1234.57'], [12345.67, '12345.7'], [123456.7, '123457'],
    [0.123456, '0.12'], [0.0123456, '0.012'], [0.00123456, '0.0012'],
    [0.1009, '0.1'], [0.01009, '0.01'], [0.9999, '1'], [0.00009999, '1e-4'],
    [0.000123456, '0.00012'], [0.0000123456, '1.2e-5'],
    [999999.9, '1e6'], [1234567, '1.23e6'], [2 ** 40, '1.1e12'],
    [Number.MAX_VALUE, '1.8e308'], [Number.MIN_VALUE, '4.9e-324'],
  ]) {
    assert.equal(formatTagNumber(value), label)
    assert.equal(formatTagNumber(-value), value === 0 ? '0' : `-${label}`)
  }
  for (const value of [NaN, Infinity, -Infinity]) assert.throws(() => formatTagNumber(value))
})

test('dragged coordinates retain their separate four-significant-digit source policy', () => {
  assert.equal(formatDraggedCoordinate(7 / 60), '0.1167')
  assert.equal(formatDraggedCoordinate(-1 / 60), '-0.01667')
  assert.equal(formatDraggedCoordinate(123.456), '123.5')
  assert.equal(formatDraggedCoordinate(1.23456e-5), '1.235e-5')
})

test('cursor positions count empty lines, newlines, and end-of-file positions', () => {
  assert.deepEqual(cursorPosition('', 0), { row: 1, column: 1 })
  assert.deepEqual(cursorPosition('a=2\n\na+3', 3), { row: 1, column: 4 })
  assert.deepEqual(cursorPosition('a=2\n\na+3', 4), { row: 2, column: 1 })
  assert.deepEqual(cursorPosition('a=2\n\na+3', 5), { row: 3, column: 1 })
  assert.deepEqual(cursorPosition('a=2\n\na+3', 8), { row: 3, column: 4 })
  assert.deepEqual(cursorPosition('a=2\n', 4), { row: 2, column: 1 })
})

test('standalone calculations and assignments expose results by original source row', () => {
  const result = runProgram('a=1/3\n\na+sqrt(4)\n1/0\nb=a+1\nc=Graph("x+y=1")\n2^40')
  assert.deepEqual(result.errors.map(error => error.row), [4])
  assert.deepEqual([...result.lineValues.keys()], [1, 3, 5, 6, 7])
  assert.equal(result.lineValues.get(1).value, 1 / 3)
  assert.equal(result.lineValues.get(3).value, 1 / 3 + 2)
  assert.equal(result.lineValues.get(6).kind, 'curve')
  assert.equal(result.graphs.length, 1)
  const fresh = runProgram('2+2')
  assert.equal(fresh.lineValues.size, 1)
  assert.equal(fresh.lineValues.get(1).value, 4)
})
