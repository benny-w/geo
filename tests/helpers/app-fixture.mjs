/* Shared app, canvas, and browser fixtures for integration tests. */
import { moduleUrl } from './load-source.mjs'
import { editorFixture, toolSearchFixture } from './editor-fixture.mjs'

// Most interaction fixtures use Classic so their pixel and color assertions stay explicit.
const { defaultSettings, getSettings, updateSettings, appearancePresets } = await import(moduleUrl('src/settings/model.ts'))
updateSettings({ ...defaultSettings(), appearance: { ...appearancePresets.Classic } })

export function enableMeasurementLabels(t) {
  const previous = getSettings()
  updateSettings({ ...previous, labels: { ...previous.labels, angle: 'style', measurement: 'style' } })
  t.after(() => updateSettings(previous))
}

export const { startApp } = await import(moduleUrl('src/app.ts'))

export function canvasFixture() {
  const calls = []
  const classes = new Set()
  const captured = new Set()
  const canvas = Object.assign(new EventTarget(), {
    width: 0, height: 0,
    focus() {},
    rect: { left: 100, top: 20, width: 800, height: 600 },
    getBoundingClientRect() { return this.rect },
    setPointerCapture(id) { captured.add(id) },
    hasPointerCapture(id) { return captured.has(id) },
    releasePointerCapture(id) { captured.delete(id) },
    classList: {
      add: name => classes.add(name), remove: name => classes.delete(name),
      toggle(name, force = !classes.has(name)) {
        if (force) classes.add(name)
        else classes.delete(name)
      },
    },
  })
  const ctx = new Proxy({ canvas }, {
    get(target, key) {
      if (key === 'measureText') return text => ({ width: text.length * 7 })
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return (...args) => ({
        kind: key, args, stops: [], addColorStop(offset, color) { this.stops.push([offset, color]) },
      })
      return key in target ? target[key] : (...args) => calls.push([key, ...args])
    },
  })
  canvas.getContext = () => ctx
  return { canvas, calls, classes, captured }
}

export function emit(target, type, properties = {}) {
  target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), properties))
}

export function browserFixture(t) {
  const frames = new Map()
  const queries = []
  const observers = []
  const window = Object.assign(new EventTarget(), { devicePixelRatio: 2 })
  let nextFrame = 0
  const globals = {
    window,
    requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame },
    cancelAnimationFrame(id) { frames.delete(id) },
    matchMedia() { const query = new EventTarget(); queries.push(query); return query },
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; observers.push(this) }
      observe() {}
      disconnect() { this.disconnected = true }
    },
  }
  for (const [key, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    })
  }
  return {
    window, frames, queries, observers,
    flush() {
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks.forEach(callback => callback())
    },
  }
}

export function pointApp(t, source, storage, persistence) {
  let dispose
  t.after(() => dispose?.())
  const browser = browserFixture(t)
  if (storage) browser.window.localStorage = storage
  const { canvas, calls, captured, classes } = canvasFixture()
  const fixture = editorFixture(source)
  const toolSearch = toolSearchFixture(fixture.toolbar)
  canvas.ownerDocument = fixture.panel.ownerDocument
  const sliderLayer = fixture.panel.ownerDocument.createElement('div')
  const commentLayer = fixture.panel.ownerDocument.createElement('div')
  const commentInsert = fixture.panel.ownerDocument.createElement('button')
  const viewControls = Object.fromEntries(['fit-all', 'rotate-left', 'rotate-right'].map(name => [`.${name}`, fixture.panel.ownerDocument.createElement('button')]))
  const renamingForm = canvas.ownerDocument.createElement('form')
  const renamingToggle = canvas.ownerDocument.createElement('button')
  const renamingFields = Object.fromEntries(['header', 'objects', 'apply', 'status', 'cancel'].map(name => {
    const element = canvas.ownerDocument.createElement(['apply', 'cancel'].includes(name) ? 'button' : 'div')
    element.className = `renaming-${name}`
    return [name, element]
  }))
  renamingForm.hidden = true
  renamingForm.append(...Object.values(renamingFields))
  renamingFields.filters = canvas.ownerDocument.createElement('details')
  renamingFields.filters.className = 'renaming-filters'
  renamingFields.filterOptions = canvas.ownerDocument.createElement('div')
  renamingFields.filterOptions.className = 'renaming-filter-options'
  renamingFields.filters.append(canvas.ownerDocument.createElement('summary'), renamingFields.filterOptions)
  renamingForm.append(renamingFields.filters)
  const renamingControls = { '.renaming-wizard': renamingForm, '.renaming-open': renamingToggle }
  canvas.focus = () => { fixture.panel.ownerDocument.activeElement = canvas }
  const ctx = canvas.getContext()
  let arc
  ctx.arc = (...args) => { arc = args; calls.push(['arc', ...args]) }
  ctx.isPointInPath = (x, y) => Math.hypot(x - arc[0], y - arc[1]) <= arc[2]
  ctx.isPointInStroke = () => false
  ctx.stroke = () => calls.push(['stroke', ctx.strokeStyle, ctx.lineWidth])
  dispose = startApp({ querySelector: selector => viewControls[selector] ?? renamingControls[selector] ?? (selector === '.comment-color-popup' ? fixture.commentColorPopup : selector === '.canvas-comments' ? commentLayer : selector === '.comment-insert' ? commentInsert : selector === 'canvas' ? canvas : selector === '.command-dialog' ? fixture.commandDialog : selector === '.canvas-menu' ? fixture.canvasMenu : selector === '.canvas-sliders' ? sliderLayer : selector === '.object-attributes' ? fixture.popup : selector === '.toolbar' ? fixture.toolbar : selector === '.number-input' ? fixture.numberInput : selector === '.axes-toggle' ? fixture.axesToggle : selector === '.configuration-wizard' ? fixture.wizard : selector === '.configuration-open' ? fixture.wizardToggle : selector === '.asymptote-wizard' ? fixture.asymptote : selector === '.asymptote-open' ? fixture.asymptoteToggle : selector === '.asymptote-preview-badge' ? fixture.asymptoteBadge : fixture.panel) }, persistence)
  const pointer = (type, x, y = 320, id = 1) => emit(canvas, type, { button: 0, pointerId: id, clientX: x, clientY: y })
  return {
    ...fixture, browser, canvas, calls, captured, classes, pointer, sliderLayer, commentLayer, commentInsert, toolSearch, viewControls,
    renamingForm, renamingToggle, renamingFields,
    dispose() { dispose?.(); dispose = undefined },
    flush() { dispose?.flush() },
    setAppearance(value, presetId, allObjects) { return dispose?.setAppearance(value, presetId, allObjects) },
    getAppearance() { return dispose?.getAppearance() },
    edit(source, range) {
      if (range) {
        fixture.input.selectionStart = range.start
        fixture.input.selectionEnd = range.end
        emit(fixture.input, 'beforeinput', { inputType: 'insertText' })
      }
      fixture.input.value = source
      emit(fixture.input, 'input')
    },
    drag(x, toX, toY = 320, finish = 'pointerup') {
      pointer('pointerdown', x)
      pointer('pointermove', toX, toY)
      pointer(finish, toX, toY)
    },
    dots() {
      calls.length = 0
      browser.flush()
      return calls.filter(([name, , , radius]) => name === 'arc' && radius === 4).map(([, x, y]) => [x, y])
    },
    // Project-history checks leave a reset construction first; pending tools consume undo as a restart.
    undo(redo = false) {
      if (fixture.commandFields.step.textContent === 'Step 1') emit(fixture.commandFields.cancel, 'click')
      canvas.focus(); emit(fixture.input.ownerDocument, 'keydown', { key: 'z', ctrlKey: true, shiftKey: redo })
    },
  }
}

export function attributeApp(t, source, storage) {
  const app = pointApp(t, source, storage)
  const group = type => app.popupElements['.attributes-groups'].children.find(section => section.firstElementChild.textContent === type)
  const field = (name, type) => type ? group(type)?.querySelector(`.attributes-${name}`) : app.popupElements[`.attributes-${name}`]
  const button = row => app.elements['.editor-visibility-lines'].children[row - 1].children[0]
  return {
    ...app, field, group, button,
    open(row) { emit(button(row), 'contextmenu') },
    set(name, value, event = 'change', type) {
      if (typeof value === 'boolean') field(name, type).checked = value
      else field(name, type).value = value
      emit(field(name, type), event)
    },
    color(index) { emit(field('colors').children[index], 'click') },
  }
}
