/*
 * Provides a minimal DOM fixture for editor and app tests.
 * Element constructor() initializes fake element state; setAttribute() stores an
 * attribute; textContent and firstElementChild expose nested content;
 * append() adds children or fragment contents; replaceChildren() resets
 * children; focus() tracks focus. classList.toggle()/contains() manage class state.
 * editorFixture() creates document factories, editor elements, and a source input.
 */
import { moduleUrl } from './load-source.mjs'
import assert from 'node:assert/strict'
const { toolPanels } = await import(moduleUrl('src/ui/toolbar/tools.ts'))

// Source assertions include the editor's automatically maintained final empty row.
export function assertEditorSource(input, source, message) {
  assert.equal(input.value, source && !source.endsWith('\n') ? `${source}\n` : source, message)
}

export function toolSearchFixture(toolbar) {
  const doc = toolbar.ownerDocument
  const make = (tag, suffix) => { const node = doc.createElement(tag); node.className = `tool-search${suffix}`; return node }
  const root = make('div', ''), popup = make('div', '-popup')
  const input = make('input', '-input'), results = make('div', '-results'), empty = make('div', '-empty')
  const field = make('label', '-field'), compact = make('button', '-compact')
  input.value = ''; field.append(input); popup.append(results, empty); root.append(compact, field, popup); toolbar.append(root)
  return { root, toggle: input, compact, field, popup, input, results, empty }
}

// Minimal DOM fixture for editor lifecycle tests; browser checks cover actual layout.
class Element extends EventTarget {
  constructor(doc, tag = 'div') {
    super()
    this.ownerDocument = doc
    this.tag = tag
    this.children = []
    this.attributes = {}
    this.style = { setProperty(name, value) { this[name] = value } }
    this.dataset = {}
    this.captured = new Set()
    this.textContent = ''
    this.hidden = false
    this.clientWidth = 0
    this.offsetWidth = 0
    if (tag === 'details') this.open = false
    this.scrollWidth = 0
    const classes = new Set()
    this.classList = {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      toggle(name, force = !classes.has(name)) {
        if (force) classes.add(name)
        else classes.delete(name)
        return force
      },
      contains: name => classes.has(name),
    }
  }
  querySelector(selector) {
    return this.children.flatMap(child => [child, ...child.descendants()]).find(child => {
      if (selector.startsWith('.')) return (child.className ?? '').split(' ').includes(selector.slice(1))
      const attr = selector.match(/^\[([^=]+)="([^"]+)"\]$/)
      if (attr) return child.attributes[attr[1]] === attr[2]
      return child.tag === selector
    }) ?? null
  }
  descendants() { return this.children.flatMap(child => [child, ...child.descendants()]) }
  contains(node) { return node === this || this.children.some(child => child.contains(node)) }
  getBoundingClientRect() { return this.rect ?? { left: 0, top: 0, right: 24, bottom: 24, width: 24, height: 24 } }
  setAttribute(name, value) { this.attributes[name] = value }
  removeAttribute(name) { delete this.attributes[name] }
  getAttribute(name) { return this.attributes[name] ?? null }
  select() { this.selectionStart = 0; this.selectionEnd = this.value.length }
  get firstElementChild() { return this.children[0] ?? null }
  get textContent() { return this._textContent + this.children.map(child => child.textContent).join('') }
  set textContent(value) { this._textContent = value; this.children = [] }
  append(...children) {
    for (const child of children) {
      if (child.tag === '#fragment') this.append(...child.children)
      else { this.children.push(child); child.parentElement = this }
    }
  }
  replaceChildren(...children) { this.children = []; this.append(...children) }
  insertBefore(child, anchor) {
    child.remove()
    const index = anchor ? this.children.indexOf(anchor) : this.children.length
    this.children.splice(index, 0, child); child.parentElement = this
  }
  cloneNode(deep = false) {
    const clone = new Element(this.ownerDocument, this.tag)
    clone.attributes = { ...this.attributes }
    for (const key of ['className', 'hidden', 'value', 'disabled', 'checked', 'open']) clone[key] = this[key]
    clone.textContent = this._textContent
    if (deep) clone.append(...this.children.map(child => child.cloneNode(true)))
    return clone
  }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click', { cancelable: true })) }
  focus() { this.focused = true; this.ownerDocument.activeElement = this }
  remove() {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this)
    this.parentElement = null
  }
  setPointerCapture(id) { this.captured.add(id) }
  hasPointerCapture(id) { return this.captured.has(id) }
  releasePointerCapture(id) { this.captured.delete(id) }
}

export function editorFixture(source = '') {
  const doc = new EventTarget()
  doc.documentElement = { clientWidth: 1024, clientHeight: 768 }
  doc.createElement = tag => new Element(doc, tag)
  doc.createDocumentFragment = () => new Element(doc, '#fragment')
  doc.body = doc.createElement('body')
  const selectors = ['textarea', '[role="status"]', '.editor-content',
    '.editor-toggle', '.editor-resize', '.editor-line-numbers', '.editor-result-lines', '.editor-gutter',
    '.editor-results', '[role="tooltip"]', '.editor-highlight-lines', '.editor-highlights',
    '.editor-visibility', '.editor-visibility-lines', '.editor-input-scroll', '.editor-input-size', '.editor-completions']
  const elements = Object.fromEntries(selectors.map(selector => [selector, new Element(doc)]))
  const panel = new Element(doc)
  panel.querySelector = selector => elements[selector]
  const input = elements.textarea
  input.tag = 'textarea'; input.id = 'equations'; doc.activeElement = input
  Object.assign(input, { value: source, selectionStart: 0, selectionEnd: 0,
    selectionDirection: 'none', scrollTop: 0, clientHeight: 500 })
  input.setRangeText = (text, start, end, selectionMode) => {
    input.value = input.value.slice(0, start) + text + input.value.slice(end)
    if (selectionMode === 'end') input.selectionStart = input.selectionEnd = start + text.length
  }
  Object.assign(elements['.editor-input-scroll'], { scrollTop: 0, scrollLeft: 0, clientWidth: 300, clientHeight: 500 })
  const popup = doc.createElement('div')
  const popupSelectors = ['.attributes-title', '.attributes-visible', '.attributes-controls', '.attributes-colors',
    '.attributes-point-style-row', '.attributes-point-style', '.attributes-thickness-row', '.attributes-size-row', '.attributes-opacity-row', '.attributes-thickness', '.attributes-size', '.attributes-opacity',
    '.attributes-precision-row', '.attributes-precision', '.attributes-label-visible', '.attributes-label', '.attributes-angle-row', '.attributes-angle-display', '.attributes-extent', '.attributes-extent-outermost',
    '.attributes-extent-arrows-row', '.attributes-extent-arrows', '.attributes-extent-status',
    '.attributes-line-label-position-row', '.attributes-line-label-position',
    '.attributes-line-controls',
    '.attributes-type-controls', '.attributes-dimensions', '.attributes-groups', '.attributes-label-row', '.attributes-label-toggle-text',
    '.attributes-custom-color', '.attributes-recent-colors', '.attributes-line-style-row', '.attributes-line-style',
    '.attributes-fill-style-row', '.attributes-fill-style', '.attributes-fill-controls',
    '.attributes-fill-color-controls', '.attributes-fill-color', '.attributes-color-controls',
    '.attributes-color-picker', '.attributes-color-picker-toggle', '.attributes-color-picker-menu',
    '.attributes-color-hue', '.attributes-color-saturation', '.attributes-color-brightness', '.attributes-color-preview', '.attributes-color-add',
    '.attributes-fill-settings', '.attributes-color-none', '.attributes-color-boundary']
  popupSelectors.push('.attributes-marker-controls', '.attributes-marker-style', '.attributes-marker-count', '.attributes-marker-size', '.attributes-marker-arcs', '.attributes-marker-count-row', '.attributes-marker-size-row')
  popupSelectors.push('.attributes-lock-row', '.attributes-locked')
  const popupElements = Object.fromEntries(popupSelectors.map(selector => [selector, doc.createElement('div')]))
  for (const [selector, element] of Object.entries(popupElements)) element.className = selector.slice(1)
  popup.querySelector = selector => popupElements[selector]
  popup.append(...Object.values(popupElements))
  const nest = (parent, ...names) => {
    for (const name of names) {
      const element = popupElements[`.attributes-${name}`]
      element.remove()
      popupElements[`.attributes-${parent}`].append(element)
    }
  }
  nest('controls', 'color-controls', 'type-controls', 'line-controls', 'label-row', 'line-label-position-row', 'groups')
  nest('line-controls', 'extent')
  nest('extent-arrows-row', 'extent-arrows')
  nest('extent', 'extent-outermost', 'extent-arrows-row', 'extent-status')
  nest('color-controls', 'colors', 'color-picker')
  nest('colors', 'color-picker-toggle')
  nest('color-picker', 'color-picker-menu')
  nest('color-picker-menu', 'color-preview', 'color-add', 'color-hue', 'color-saturation', 'color-brightness', 'custom-color', 'recent-colors')
  popupElements['.attributes-color-picker'].hidden = true
  nest('type-controls', 'dimensions')
  nest('line-style-row', 'line-style')
  nest('fill-style-row', 'fill-style')
  nest('point-style-row', 'point-style')
  nest('precision-row', 'precision')
  nest('dimensions', 'point-style-row', 'thickness-row', 'size-row', 'line-style-row', 'angle-row', 'precision-row', 'marker-controls', 'fill-controls')
  nest('marker-controls', 'marker-style', 'marker-count-row', 'marker-size-row')
  nest('marker-count-row', 'marker-count')
  nest('marker-size-row', 'marker-size')
  nest('marker-style', 'marker-arcs')
  nest('fill-controls', 'fill-color-controls', 'fill-settings')
  nest('fill-settings', 'fill-style-row', 'opacity-row')
  const fillColorRoot = popupElements['.attributes-fill-color-controls']
  function colorControls(root, colorInput = doc.createElement('input')) {
    const fields = Object.fromEntries(['colors', 'color-picker', 'color-picker-toggle', 'color-picker-menu', 'color-preview', 'color-add', 'recent-colors', 'color-hue', 'color-saturation', 'color-brightness'].map(name => {
      const element = doc.createElement(['color-picker-toggle', 'color-add'].includes(name) ? 'button' : 'div')
      element.className = `attributes-${name}`
      return [name, element]
    }))
    colorInput.remove()
    fields.colors.append(fields['color-picker-toggle'])
    fields['color-picker'].hidden = true
    fields['color-picker-menu'].append(fields['color-preview'], fields['color-add'], fields['color-hue'], fields['color-saturation'], fields['color-brightness'], colorInput, fields['recent-colors'])
    fields['color-picker'].append(fields['color-picker-menu'])
    root.append(fields.colors, fields['color-picker'])
    return fields
  }
  const fillInput = popupElements['.attributes-fill-color']
  fillInput.className = 'attributes-custom-color attributes-fill-color'
  const fillFields = colorControls(fillColorRoot, fillInput)
  for (const name of ['none', 'boundary']) {
    const button = popupElements[`.attributes-color-${name}`]
    button.className = `attributes-color attributes-color-${name}`
    button.remove()
    fillFields.colors.append(button)
  }
  for (const name of ['thickness', 'size', 'opacity']) nest(`${name}-row`, name)
  nest('angle-row', 'angle-display')
  nest('line-label-position-row', 'line-label-position')
  nest('label-row', 'label-visible', 'label-toggle-text', 'label')
  popup.offsetWidth = 280
  popup.offsetHeight = 180
  panel.popup = popup
  const canvasMenu = doc.createElement('div')
  canvasMenu.hidden = true
  canvasMenu.offsetWidth = 280
  canvasMenu.offsetHeight = 360
  const menuMain = doc.createElement('div'); menuMain.className = 'canvas-menu-main'
  canvasMenu.append(menuMain)
  const menuElements = Object.fromEntries(['paste', 'cut', 'copy', 'delete', 'rename', 'trace', 'expand', 'appearance', 'visible', 'visible-text', 'labels', 'locked', 'status'].map(name => {
    const element = doc.createElement(['paste', 'cut', 'copy', 'delete', 'rename', 'trace', 'expand'].includes(name) ? 'button' : 'div')
    element.className = `canvas-menu-${name}`
    element.focus = () => { doc.activeElement = element }
    return [name, element]
  }))
  menuMain.append(...Object.values(menuElements))
  const menuLabels = doc.createElement('label')
  menuElements.labels.remove()
  menuLabels.append(menuElements.labels)
  menuMain.append(menuLabels)
  const menuLock = doc.createElement('label')
  menuElements.locked.remove(); menuLock.append(menuElements.locked); menuMain.append(menuLock)
  const renameForm = doc.createElement('form'); renameForm.className = 'object-rename'; renameForm.hidden = true
  for (const name of ['name', 'label', 'error', 'cancel']) {
    const field = doc.createElement(['name', 'label'].includes(name) ? 'input' : name === 'cancel' ? 'button' : 'div')
    field.className = `object-rename-${name}`
    field.focus = () => { doc.activeElement = field }
    if (name === 'name') field.select = () => { field.selectionStart = 0; field.selectionEnd = field.value.length }
    renameForm.append(field)
  }
  const renameLabelField = doc.createElement('label'); renameLabelField.className = 'object-rename-label-field'
  const renameLabel = renameForm.querySelector('.object-rename-label')
  renameLabel.remove()
  renameLabelField.append(renameLabel)
  renameForm.append(renameLabelField)
  canvasMenu.append(renameForm)
  const menuColors = doc.createElement('div')
  menuColors.className = 'attributes-color-controls'
  const menuInput = doc.createElement('input')
  menuInput.className = 'attributes-custom-color'
  colorControls(menuColors, menuInput)
  menuElements.appearance.append(menuColors)
  const commentColorPopup = doc.createElement('div'); commentColorPopup.className = 'comment-color-popup'; commentColorPopup.hidden = true
  const commentColorRoot = doc.createElement('div'); commentColorRoot.className = 'attributes-color-controls'
  const commentColorInput = doc.createElement('input'); commentColorInput.className = 'attributes-custom-color'
  colorControls(commentColorRoot, commentColorInput)
  for (const name of ['title', 'close']) {
    const node = doc.createElement(name === 'close' ? 'button' : 'strong'); node.className = `comment-colors-${name}`
    commentColorPopup.append(node)
  }
  commentColorPopup.append(commentColorRoot)
  const toolbar = doc.createElement('div')
  const selectMode = doc.createElement('button'); selectMode.className = 'select-mode'
  selectMode.setAttribute('data-mode', 'pointer'); selectMode.setAttribute('aria-label', 'Select')
  selectMode.setAttribute('aria-pressed', 'true'); selectMode.append(doc.createElement('img'))
  toolbar.append(selectMode)
  const commandDialog = doc.createElement('div'); commandDialog.hidden = true
  const commandForm = doc.createElement('form'); commandForm.className = 'command-form'
  const commandFields = Object.fromEntries(['heading', 'name-divider', 'back-divider', 'back', 'step', 'method-row', 'method', 'fields', 'status', 'error', 'submit', 'cancel'].map(key => {
    const field = doc.createElement(key === 'method' ? 'select' : ['cancel', 'submit', 'back'].includes(key) ? 'button' : 'div')
    field.className = `command-${key}`; commandForm.append(field)
    return [key, field]
  }))
  commandDialog.append(commandForm)
  const constructionFeedback = doc.createElement('output')
  constructionFeedback.className = 'construction-feedback'
  for (const key of ['heading', 'name-divider', 'step', 'status']) commandDialog.insertBefore(commandFields[key], commandForm)
  commandDialog.insertBefore(constructionFeedback, commandFields.step)
  for (const key of ['error', 'back-divider', 'back', 'cancel']) { commandFields[key].remove(); commandDialog.append(commandFields[key]) }
  const tools = { pointer: selectMode }, toggles = [], menus = [], choices = []
  toolPanels.forEach((entries, i) => {
    const group = doc.createElement('div')
    group.className = 'tool-panel'
    group.setAttribute('data-panel', String(i))
    const primary = doc.createElement('button')
    primary.className = 'tool-primary'
    primary.setAttribute('aria-pressed', 'false')
    primary.append(doc.createElement('img'))
    const toggle = doc.createElement('button')
    toggle.className = 'tool-toggle'
    toggles.push(toggle)
    const menu = doc.createElement('div')
    menu.className = 'tool-menu'
    menus.push(menu)
    const items = entries.map(entry => {
      const item = doc.createElement('button')
      item.setAttribute('data-choice', entry.mode)
      item.append(doc.createElement('img'))
      tools[entry.mode] = item
      return item
    })
    choices.push(items)
    tools[entries[0].mode] = primary
    menu.append(...items)
    group.append(primary, toggle, menu)
    toolbar.append(group)
  })
  const numberInput = doc.createElement('div')
  numberInput.hidden = true
  const numberForm = doc.createElement('form')
  const numberLabel = doc.createElement('label')
  const numberField = doc.createElement('input')
  const numberError = doc.createElement('div')
  numberError.setAttribute('role', 'status')
  const numberCancel = doc.createElement('button')
  numberCancel.className = 'number-cancel'
  numberForm.append(numberLabel, numberField, numberError, numberCancel)
  numberInput.append(numberForm)
  const axesToggle = doc.createElement('button')
  const wizardToggle = doc.createElement('button')
  const wizard = doc.createElement('aside')
  wizard.hidden = true
  const wizardForm = doc.createElement('form')
  const wizardInput = doc.createElement('textarea')
  wizardInput.className = 'configuration-conditions'
  wizardInput.value = ''
  const wizardSubmit = doc.createElement('button')
  wizardSubmit.className = 'configuration-submit'
  const wizardClose = doc.createElement('button')
  wizardClose.className = 'configuration-close'
  const wizardStatus = doc.createElement('output')
  wizardStatus.className = 'configuration-status'
  const wizardProgress = doc.createElement('progress')
  wizardProgress.className = 'configuration-progress'
  wizardProgress.max = 1
  wizardProgress.value = 0
  wizardProgress.hidden = true
  const wizardResults = doc.createElement('div')
  wizardResults.className = 'configuration-results'
  const wizardSymmetries = Object.fromEntries(['rotations', 'reflections', 'translations'].map(name => {
    const checkbox = doc.createElement('input')
    checkbox.className = `configuration-count-${name}`
    checkbox.checked = false
    return [name, checkbox]
  }))
  const wizardAlignment = Object.fromEntries(['direction', 'points', 'first', 'second'].map(name => {
    const node = doc.createElement(name === 'points' ? 'div' : 'select')
    node.className = name === 'direction' ? 'configuration-alignment' : `configuration-alignment-${name}`
    node.value = ''
    return [name, node]
  }))
  wizardAlignment.points.hidden = true
  wizardAlignment.points.append(wizardAlignment.first, wizardAlignment.second)
  wizardForm.append(wizardInput, wizardAlignment.direction, wizardAlignment.points, ...Object.values(wizardSymmetries), wizardSubmit)
  wizard.append(wizardClose, wizardForm, wizardProgress, wizardStatus, wizardResults)
  const asymptoteToggle = doc.createElement('button'), asymptoteBadge = doc.createElement('div')
  const asymptote = doc.createElement('aside')
  asymptote.hidden = true; asymptoteBadge.hidden = true
  const asymptoteNodes = Object.fromEntries(['style-preset', 'image-width', 'image-height', 'image-width-unit', 'image-height-unit', 'point-unit', 'stroke-unit', 'arrow-scale', 'angle-scale', 'marker-scale', 'arrow-unit', 'angle-unit', 'marker-unit', 'axis-scale', 'axes', 'axes-options', 'grid', 'ticks', 'numbers', 'step-x', 'step-y', 'axis-style', 'axis-x', 'axis-y', 'axis-font', 'origin-x', 'origin-y', 'preset', 'point-scale', 'stroke-scale', 'unitsize', 'font', 'automatic', 'outline', 'hide-shading', 'symbolic', 'aops', 'crop-left', 'crop-right', 'crop-bottom', 'crop-top', 'labels', 'status', 'copy', 'download', 'close'].map(key => {
    const node = doc.createElement(['labels', 'status'].includes(key) ? 'div' : ['copy', 'download', 'close'].includes(key) ? 'button' : 'input')
    node.className = `asymptote-${key}`; node.value = key.startsWith('image-') && key.endsWith('-unit') ? 'cm' : ''; asymptote.append(node); return [key, node]
  }))
  panel.axesToggle = axesToggle
  panel.toolbar = toolbar
  panel.numberInput = numberInput
  return { panel, input, axesToggle, numberInput, numberForm, numberField, numberError, numberCancel, toggles, menus, choices, popup, popupElements, toolbar, tools,
    commandDialog, commandForm, commandFields, constructionFeedback,
    canvasMenu, menuElements, commentColorPopup,
    wizard, wizardToggle, wizardForm, wizardInput, wizardSubmit, wizardClose, wizardStatus, wizardProgress, wizardResults, wizardSymmetries, wizardAlignment,
    asymptote, asymptoteToggle, asymptoteBadge, asymptoteNodes,
    errors: elements['[role="status"]'], elements }
}
