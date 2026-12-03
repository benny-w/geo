/* Web font completion must repaint idle canvases and release viewport listeners. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { browserFixture, canvasFixture } from './helpers/app-fixture.mjs'

const { createViewport } = await import(moduleUrl('src/canvas/viewport.ts'))

for (const failure of [false, true]) {
  test(`label font ${failure ? 'failure keeps fallback text usable' : 'completion redraws an idle viewport'}`, async t => {
    let viewport
    t.after(() => viewport?.dispose())
    const browser = browserFixture(t)
    const { canvas } = canvasFixture()
    const fonts = new EventTarget()
    let complete
    const pending = new Promise((resolve, reject) => { complete = failure ? reject : resolve })
    fonts.load = (font, text) => {
      assert.equal(font, '14px "Geometry Labels", serif')
      assert.equal(text, 'Aa0α', 'load both roman and math-italic faces before drawing labels')
      return pending
    }
    canvas.ownerDocument = { fonts }
    viewport = createViewport(canvas, () => [{ row: 1, name: 'A',
      equation: { kind: 'point', point: { x: 0, y: 0 } } }])
    browser.flush()
    assert.equal(browser.frames.size, 0)

    complete(failure ? new Error('Font unavailable') : [])
    await Promise.resolve()
    fonts.dispatchEvent(new Event('loadingdone'))
    assert.equal(browser.frames.size, 1, 'font loading schedules a redraw without user interaction')
    browser.flush()
    assert.equal(browser.frames.size, 0)

    viewport.dispose()
    fonts.dispatchEvent(new Event('loadingdone'))
    assert.equal(browser.frames.size, 0, 'disposed viewports no longer respond to font events')
  })
}
