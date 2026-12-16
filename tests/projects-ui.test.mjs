/* The project browser routes compact controls and releases listeners on rerender/disposal. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit } from './helpers/app-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'
import { actionDialogFixture } from './helpers/action-dialog-fixture.mjs'

const { createProjectsUI } = await import(moduleUrl('src/ui/projects/index.ts'))
const settle = () => new Promise(resolve => setImmediate(resolve))

function fixture(t, overrides = {}) {
  const browser = browserFixture(t)
  for (const name of ['prompt', 'confirm', 'alert']) browser.window[name] = () => assert.fail('Use in-app dialogs')
  const { panel } = editorFixture()
  const document = panel.ownerDocument
  const selectors = ['.projects-dialog', '.projects-grid', '.projects-search', '.projects-empty', '.project-name', '.project-save-status',
    '.projects-error', '.projects-file', '.projects-open', '.project-bar', '.projects-new', '.projects-close', '.projects-import',
    '.projects-new-folder', '.projects-path', '.projects-move-dialog', '.projects-move-name', '.projects-move-folder',
    '.projects-move-form', '.projects-move-close']
  const elements = Object.fromEntries(selectors.map(selector => [selector, document.createElement('div')]))
  const dialog = elements['.projects-dialog']
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false }
  dialog.removeAttribute = name => { delete dialog.attributes[name] }
  const moveDialog = elements['.projects-move-dialog']
  moveDialog.showModal = () => { moveDialog.open = true }
  moveDialog.close = () => { moveDialog.open = false }
  const calls = []
  const actions = Object.fromEntries(['browse', 'create', 'open', 'copy', 'rename', 'remove', 'export', 'import',
    'createFolder', 'renameFolder', 'removeFolder', 'move']
    .map(name => [name, async (...args) => { calls.push([name, ...args]) }]))
  const root = { ownerDocument: document, querySelector: selector => elements[selector] }
  const actionDialog = actionDialogFixture(document)
  actionDialog.install(root)
  const ui = createProjectsUI(root, { ...actions, ...overrides })
  t.after(() => ui.dispose())
  return { ui, calls, elements, dialog, moveDialog, actionDialog, document, grid: elements['.projects-grid'] }
}

function accept(fixture, value) {
  const dialog = fixture.actionDialog.dialog
  assert.equal(dialog.open, true)
  if (value !== undefined) dialog.querySelector('.ui-action-input').value = value
  emit(dialog.querySelector('form'), 'submit')
}

const openButton = card => card.querySelector('.project-card-open')
const actionButton = (card, label) => card.querySelector('.project-card-actions').children.find(button => button.textContent === label)

const projects = [
  { id: 'one', name: '<First>', updatedAt: 100, thumbnail: 'data:image/png;base64,AAAA' },
  { id: 'two', name: 'Second', updatedAt: 200, thumbnail: '' },
]

test('project-bar buttons pass undo and redo through after settings closes while name edits remain local',t=>{
 const f=fixture(t),bar=f.elements['.project-bar'],name=f.elements['.project-name']
 function blocked(element,target,properties) {
  let stopped=false
  const event=Object.assign(new Event('keydown',{cancelable:true}),properties)
  Object.defineProperty(event,'target',{value:target})
  event.stopPropagation=()=>{stopped=true}
  element.dispatchEvent(event)
  assert.equal(event.defaultPrevented,false)
  return stopped
 }
 const button=f.elements['.projects-open']
 for(const keys of [{key:'z',ctrlKey:true},{key:'Z',metaKey:true,shiftKey:true},{key:'y',ctrlKey:true}]) {
  assert.equal(blocked(bar,button,keys),false)
  assert.equal(blocked(bar,name,keys),true)
  assert.equal(blocked(f.dialog,button,keys),true)
 }
 assert.equal(blocked(bar,button,{key:'v'}),true)
 assert.equal(blocked(bar,button,{key:'z',ctrlKey:true,altKey:true}),true)
})

test('library displays previews and routes card actions to the correct project', async t => {
  const f = fixture(t)
  f.ui.show(projects, 'one')
  assert.equal(f.dialog.open, true)
  assert.equal(f.grid.children.length, 2)
  const [first, second] = f.grid.children
  assert.equal(first.classList.contains('is-active'), true)
  assert.equal(openButton(first).attributes['aria-label'], 'Open <First>')
  assert.equal(first.querySelector('img').src, projects[0].thumbnail)
  assert.equal(first.querySelector('.project-card-name').textContent, '<First>')
  emit(openButton(second), 'click')
  await settle()
  emit(actionButton(first, 'Copy'), 'click')
  await settle()
  emit(actionButton(second, 'Export'), 'click')
  await settle()
  emit(actionButton(first, 'Delete'), 'click')
  accept(f)
  await settle()
  assert.deepEqual(f.calls, [['open', 'two'], ['copy', 'one'], ['export', 'two'], ['remove', 'one']])
})

test('copying a project shows and focuses the duplicate before the current project', async t => {
  const [active, original] = projects
  const copy = { ...original, id: 'copy', name: 'Second copy', updatedAt: active.updatedAt }
  const folder = { id: 'folder', name: 'Folder' }
  const f = fixture(t, { async copy(id) {
    assert.equal(id, original.id)
    f.ui.show([copy, ...projects], active.id, [folder], undefined, copy.id)
  } })
  f.ui.show(projects, active.id, [folder])
  emit(actionButton(f.grid.children[2], 'Copy'), 'click')
  await settle()

  const [folderCard, copyCard, activeCard, originalCard] = f.grid.children
  assert.equal(openButton(folderCard).attributes['aria-label'], 'Open folder Folder')
  assert.equal(openButton(copyCard).attributes['aria-label'], 'Open Second copy')
  assert.equal(f.document.activeElement, openButton(copyCard))
  assert.equal(openButton(activeCard).attributes['aria-current'], 'true')
  assert.equal(openButton(originalCard).attributes['aria-label'], 'Open Second')
  assert.equal(f.dialog.open, true)
})

test('name search matches projects across folders and keeps project actions and locations', async t => {
  const f = fixture(t)
  const folders = [{ id: 'a', name: 'Triangles' }, { id: 'b', name: 'Circles', parentId: 'a' }]
  const library = [...projects, { ...projects[1], id: 'nested', name: 'First circle', folderId: 'b' }]
  f.ui.show(library, 'nested', folders, 'a')
  const oldFolder = openButton(f.grid.children[0])
  const search = f.elements['.projects-search']
  search.focus()
  search.value = '  FIRST  '
  emit(search, 'input')
  assert.equal(f.document.activeElement, search)
  assert.deepEqual(f.grid.children.map(card => card.querySelector('.project-card-name').textContent), ['<First>', 'First circle'])
  assert.deepEqual(f.grid.children.map(card => card.querySelector('.project-card-path').textContent), ['Projects', 'Projects / Triangles / Circles'])
  assert.equal(f.grid.children[1].classList.contains('is-active'), true)
  assert.equal(f.elements['.projects-empty'].hidden, true)
  emit(oldFolder, 'click')
  emit(openButton(f.grid.children[1]), 'click')
  await settle()
  emit(actionButton(f.grid.children[0], 'Copy'), 'click')
  await settle()
  assert.deepEqual(f.calls, [['open', 'nested'], ['copy', 'one']])

  search.value = 'Triangles'
  emit(search, 'input')
  assert.equal(f.grid.children.length, 0)
  assert.equal(f.elements['.projects-empty'].hidden, false)
  for (const value of ['', '   ']) {
    search.value = value
    emit(search, 'input')
    assert.equal(f.grid.children.length, 1)
    assert.equal(openButton(f.grid.children[0]).attributes['aria-label'], 'Open folder Circles')
    assert.equal(f.elements['.projects-empty'].hidden, true)
  }
})

test('search uses refreshed project names and resets on folder navigation or reopening', t => {
  const f = fixture(t)
  const folders = [{ id: 'a', name: 'Folder' }]
  f.ui.show(projects, undefined, folders)
  const search = f.elements['.projects-search']
  search.value = 'second'
  emit(search, 'input')
  f.ui.show([{ ...projects[1], name: 'Renamed' }], undefined, folders)
  assert.equal(search.value, 'second')
  assert.equal(f.grid.children.length, 0)
  assert.equal(f.elements['.projects-empty'].hidden, false)
  f.ui.show(projects, undefined, folders, 'a')
  assert.equal(search.value, '')
  assert.equal(f.elements['.projects-empty'].hidden, true)
  search.value = 'second'
  emit(search, 'input')
  f.ui.close()
  f.ui.show(projects, undefined, folders, 'a')
  assert.equal(search.value, '')
  assert.equal(f.grid.children.length, 0)
  assert.equal(f.elements['.projects-empty'].hidden, true)
})

test('search releases old result handlers and stops responding after disposal', async t => {
  const f = fixture(t)
  f.ui.show(projects)
  const oldOpen = openButton(f.grid.children[0])
  const search = f.elements['.projects-search']
  search.value = 'second'
  emit(search, 'input')
  emit(oldOpen, 'click')
  f.ui.dispose()
  search.value = 'first'
  emit(search, 'input')
  assert.equal(f.grid.children.length, 1)
  assert.equal(f.grid.children[0].querySelector('.project-card-name').textContent, 'Second')
  emit(openButton(f.grid.children[0]), 'click')
  await settle()
  assert.deepEqual(f.calls, [])
  assert.equal(f.dialog.open, false)
})

test('renaming emits a change and a failed operation leaves concise feedback', async t => {
  const f = fixture(t, { async create() { throw Error('Storage full') } })
  f.ui.setActive(projects[0])
  const name = f.elements['.project-name']
  name.value = 'New name'
  emit(name, 'change')
  await settle()
  assert.deepEqual(f.calls, [['rename', 'one', 'New name']])
  emit(f.elements['.projects-new'], 'click')
  await settle()
  assert.equal(f.elements['.projects-error'].textContent, 'Storage full')
  assert.equal(f.elements['.projects-error'].hidden, false)
  assert.equal(f.dialog.open, true)
})

test('rerendering removes old card handlers and disposal removes navigation handlers', async t => {
  const f = fixture(t)
  f.ui.show(projects)
  const old = openButton(f.grid.children[0])
  f.ui.show([projects[1]])
  emit(old, 'click')
  await settle()
  assert.deepEqual(f.calls, [])
  f.ui.dispose()
  emit(openButton(f.grid.children[0]), 'click')
  emit(f.elements['.projects-open'], 'click')
  emit(f.elements['.projects-new'], 'click')
  await settle()
  assert.deepEqual(f.calls, [])
  assert.equal(f.dialog.open, false)
})

test('folder navigation filters projects and offers full paths for moving them', async t => {
  const f = fixture(t)
  const folders = [{ id: 'a', name: 'Triangles' }, { id: 'b', name: 'Circles', parentId: 'a' }]
  const nested = { ...projects[1], folderId: 'b' }
  f.ui.show([projects[0], nested], 'two', folders)
  assert.equal(f.grid.children.length, 2)
  assert.equal(openButton(f.grid.children[0]).attributes['aria-label'], 'Open folder Triangles')
  assert.equal(f.grid.querySelector('select'), null)
  const move = actionButton(f.grid.children[1], 'Move')
  assert.equal(move.attributes['aria-label'], 'Move <First> to folder')
  emit(move, 'click')
  const select = f.elements['.projects-move-folder']
  assert.equal(f.moveDialog.open, true)
  assert.equal(f.document.activeElement, select)
  assert.equal(f.elements['.projects-move-name'].textContent, '<First>')
  assert.deepEqual(select.children.map(option => option.textContent), ['Projects', 'Triangles', 'Triangles / Circles'])
  select.value = 'b'
  emit(f.elements['.projects-move-form'], 'submit')
  await settle()
  assert.equal(f.moveDialog.open, false)
  emit(openButton(f.grid.children[0]), 'click')
  await settle()
  assert.deepEqual(f.calls, [['move', 'one', 'b'], ['browse', 'a']])

  f.ui.show([projects[0], nested], 'two', folders, 'b')
  assert.equal(f.grid.children.length, 1)
  assert.equal(openButton(f.grid.children[0]).attributes['aria-current'], 'true')
  const path = f.elements['.projects-path']
  assert.deepEqual(path.children.map(link => link.textContent), ['Projects', 'Triangles', 'Circles'])
  assert.equal(path.children[2].attributes['aria-current'], 'page')
  emit(path.children[1], 'click')
  await settle()
  emit(path.children[0], 'click')
  await settle()
  assert.deepEqual(f.calls.slice(2), [['browse', 'a'], ['browse', null]])
})

test('folder creation, new projects, imports, rename, and delete use the current folder', async t => {
  const f = fixture(t)
  const folders = [{ id: 'a', name: 'Triangles' }, { id: 'b', name: 'Circles', parentId: 'a' }]
  f.ui.show([], undefined, folders, 'a')
  emit(f.elements['.projects-new-folder'], 'click')
  accept(f, 'New folder')
  await settle()
  emit(f.elements['.projects-new'], 'click')
  await settle()
  const file = { name: 'Imported.geometry' }
  f.elements['.projects-file'].files = [file]
  emit(f.elements['.projects-file'], 'change')
  await settle()
  const card = f.grid.children[0]
  const rename = card.querySelector('.project-rename')
  assert.equal(rename.attributes['aria-label'], 'Rename folder Circles')
  emit(rename, 'click')
  const input = card.querySelector('.project-card-name-input')
  input.value = 'New folder'
  emit(input, 'keydown', { key: 'Enter' })
  await settle()
  emit(actionButton(card, 'Delete'), 'click')
  accept(f)
  await settle()
  assert.deepEqual(f.calls, [['createFolder', 'New folder', 'a'], ['create', 'a'], ['import', file, 'a'],
    ['renameFolder', 'b', 'New folder'], ['removeFolder', 'b']])
})

test('folder and move handlers are released on rerender and disposal', async t => {
  const f = fixture(t)
  f.ui.show(projects, undefined, [{ id: 'a', name: 'Folder' }])
  const open = openButton(f.grid.children[0])
  const move = actionButton(f.grid.children[1], 'Move')
  const rename = f.grid.children[1].querySelector('.project-rename')
  const breadcrumb = f.elements['.projects-path'].children[0]
  emit(move, 'click')
  assert.equal(f.moveDialog.open, true)
  f.ui.show(projects)
  assert.equal(f.moveDialog.open, false)
  emit(open, 'click')
  emit(move, 'click')
  emit(rename, 'click')
  emit(breadcrumb, 'click')
  f.ui.dispose()
  emit(f.elements['.projects-new-folder'], 'click')
  await settle()
  assert.deepEqual(f.calls, [])
})

test('the title field grows with typing and restores its size when a rename fails', async t => {
  const f = fixture(t, { async rename() { throw Error('Rename failed') } })
  const name = f.elements['.project-name']
  f.ui.setActive(projects[0])
  const initialSize = name.size
  name.value = 'A long project name with many more characters than the original title'
  emit(name, 'input')
  assert.ok(name.size > initialSize)
  assert.equal(name.dataset.tooltip, name.value)
  emit(name, 'change')
  await settle()
  assert.equal(name.value, projects[0].name)
  assert.equal(name.size, initialSize)
})

test('the pencil beside a project title renames only that project', async t => {
  const f = fixture(t)
  window.prompt = () => assert.fail('Rename must stay inline')
  f.ui.show(projects)
  const card = f.grid.children[1]
  const rename = card.querySelector('.project-rename')
  assert.equal(rename.attributes['aria-label'], 'Rename Second')
  assert.equal(openButton(card).contains(rename), false)
  emit(rename, 'click')
  const input = card.querySelector('.project-card-name-input')
  assert.equal(f.document.activeElement, input)
  assert.equal(input.value, 'Second')
  assert.equal(input.selectionEnd, input.value.length)
  assert.equal(openButton(card).disabled, true)
  assert.equal(openButton(card).contains(input), false)
  input.value = ' Renamed '
  emit(input, 'keydown', { key: 'Enter' })
  emit(input, 'blur')
  await settle()
  assert.deepEqual(f.calls, [['rename', 'two', 'Renamed']])
  assert.equal(card.querySelector('.project-card-name-input'), null)
  assert.equal(openButton(card).disabled, false)
  assert.equal(f.document.activeElement, rename)
})

test('inline renames cancel on Escape, save on blur, and release stale handlers', async t => {
 const f = fixture(t)
 f.ui.show(projects)
 const card = f.grid.children[0], rename = card.querySelector('.project-rename')
 emit(rename, 'click')
 let input = card.querySelector('.project-card-name-input')
 input.value = 'Cancelled'
 emit(input, 'keydown', { key: 'Escape' })
 emit(input, 'blur')
 await settle()
 assert.deepEqual(f.calls, [])
 assert.equal(card.querySelector('.project-card-name-input'), null)
 assert.equal(f.document.activeElement, rename)
 emit(rename, 'click')
 input = card.querySelector('.project-card-name-input')
 input.value = 'New title'
 emit(input, 'blur')
 await settle()
 assert.deepEqual(f.calls, [['rename', 'one', 'New title']])
 emit(rename, 'click')
 input = card.querySelector('.project-card-name-input')
 input.value = 'Stale edit'
 f.ui.show(projects)
 emit(input, 'blur')
 f.ui.dispose()
 emit(input, 'keydown', { key: 'Enter' })
 await settle()
 assert.deepEqual(f.calls, [['rename', 'one', 'New title']])
})

test('a failed inline rename restores the title and reports the error', async t => {
 const f = fixture(t, { async rename() { throw Error('Rename failed') } })
 f.ui.show(projects)
 const card = f.grid.children[0]
 emit(card.querySelector('.project-rename'), 'click')
 const input = card.querySelector('.project-card-name-input')
 input.value = 'New title'
 emit(input, 'keydown', { key: 'Enter' })
 await settle()
 assert.equal(card.querySelector('.project-card-name-input'), null)
 assert.equal(card.querySelector('.project-card-name').textContent, '<First>')
 assert.equal(openButton(card).disabled, false)
 assert.equal(f.elements['.projects-error'].textContent, 'Rename failed')
})

test('move popup cancels without moving and restores focus to its trigger', async t => {
  const f = fixture(t)
  const folders = [{ id: 'a', name: 'Folder' }]
  f.ui.show(projects, undefined, folders)
  const move = actionButton(f.grid.children[1], 'Move')
  for (const cancel of [() => emit(f.moveDialog, 'cancel'), () => emit(f.elements['.projects-move-close'], 'click')]) {
    emit(move, 'click')
    f.elements['.projects-move-folder'].value = 'a'
    cancel()
    assert.equal(f.moveDialog.open, false)
    assert.equal(f.document.activeElement, move)
    emit(f.elements['.projects-move-form'], 'submit')
  }
  await settle()
  assert.deepEqual(f.calls, [])
  emit(move, 'click')
  f.ui.close()
  assert.equal(f.moveDialog.open, false)
  assert.equal(f.dialog.open, false)
})

test('move popup starts in the current folder, supports the root, and reports failed moves', async t => {
  const f = fixture(t)
  const folders = [{ id: 'a', name: 'Folder' }]
  f.ui.show([{ ...projects[0], folderId: 'a' }], undefined, folders, 'a')
  const move = actionButton(f.grid.children[0], 'Move')
  emit(move, 'click')
  const select = f.elements['.projects-move-folder']
  assert.equal(select.value, 'a')
  emit(f.elements['.projects-move-form'], 'submit')
  await settle()
  assert.deepEqual(f.calls, [])
  emit(move, 'click')
  select.value = ''
  emit(f.elements['.projects-move-form'], 'submit')
  await settle()
  assert.deepEqual(f.calls, [['move', 'one', undefined]])

  const failed = fixture(t, { async move() { throw Error('Move failed') } })
  failed.ui.show(projects, undefined, folders)
  emit(actionButton(failed.grid.children[1], 'Move'), 'click')
  failed.elements['.projects-move-folder'].value = 'a'
  emit(failed.elements['.projects-move-form'], 'submit')
  await settle()
  assert.equal(failed.moveDialog.open, false)
  assert.equal(failed.dialog.open, true)
  assert.equal(failed.elements['.projects-error'].textContent, 'Move failed')
})

test('New folder uses an in-app validated name form and cancellation makes no storage calls', async t => {
  const f = fixture(t), trigger = f.elements['.projects-new-folder']
  f.ui.show([], undefined, [{ id: 'parent', name: 'Parent' }], 'parent')
  emit(trigger, 'click')
  const dialog = f.actionDialog.dialog, input = dialog.querySelector('.ui-action-input')
  assert.equal(dialog.querySelector('.ui-action-title').textContent, 'New folder')
  assert.equal(f.document.activeElement, input)
  input.value = '   '; accept(f)
  assert.equal(dialog.open, true)
  assert.equal(input.getAttribute('aria-invalid'), 'true')
  assert.equal(dialog.querySelector('.ui-action-error').textContent, 'Enter a folder name.')
  emit(dialog, 'cancel'); await settle()
  assert.equal(dialog.open, false)
  assert.equal(f.document.activeElement, trigger)
  assert.deepEqual(f.calls, [])
  emit(trigger, 'click'); accept(f, '  Triangle constructions  '); await settle()
  assert.deepEqual(f.calls, [['createFolder', 'Triangle constructions', 'parent']])
})

test('project and folder deletion share confirmation and cannot continue after cancellation or rerender', async t => {
  const f = fixture(t)
  f.ui.show(projects, undefined, [{ id: 'folder', name: 'Folder' }])
  const folderDelete = actionButton(f.grid.children[0], 'Delete'), projectDelete = actionButton(f.grid.children[1], 'Delete')
  emit(folderDelete, 'click')
  const dialog = f.actionDialog.dialog
  assert.equal(dialog.querySelector('.ui-action-title').textContent, 'Delete folder')
  assert.equal(f.document.activeElement, dialog.querySelector('.ui-action-cancel'))
  emit(dialog.querySelector('.ui-action-cancel'), 'click'); await settle()
  assert.equal(f.document.activeElement, folderDelete)
  assert.deepEqual(f.calls, [])
  emit(projectDelete, 'click')
  assert.equal(dialog.querySelector('.ui-action-title').textContent, 'Delete project')
  f.ui.show(projects)
  acceptClosedForm(dialog); await settle()
  assert.deepEqual(f.calls, [])
  emit(actionButton(f.grid.children[0], 'Delete'), 'click')
  accept(f); emit(dialog.querySelector('form'), 'submit'); await settle()
  assert.deepEqual(f.calls, [['remove', 'one']])
})

function acceptClosedForm(dialog) {
  assert.equal(dialog.open, false)
  emit(dialog.querySelector('form'), 'submit')
}

test('folder creation reports storage errors and pending naming is canceled by closing or disposing Projects', async t => {
  const f = fixture(t, { async createFolder() { throw Error('Storage unavailable') } })
  f.ui.show(projects)
  const trigger = f.elements['.projects-new-folder']
  emit(trigger, 'click'); accept(f, 'Folder'); await settle()
  assert.equal(f.elements['.projects-error'].textContent, 'Storage unavailable')
  assert.equal(f.dialog.open, true)
  for (const close of [() => f.ui.close(), () => f.ui.dispose()]) {
    emit(trigger, 'click')
    close()
    acceptClosedForm(f.actionDialog.dialog)
    await settle()
  }
  assert.deepEqual(f.calls, [])
})
