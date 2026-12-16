/* Project libraries preserve complete independent documents and survive interrupted saves. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import { moduleUrl } from './helpers/load-source.mjs'

const { openProjectStorage, emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))

function memoryStorage() {
  const entries = new Map()
  return { entries, getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) }
}

function workspace() {
  const document = createDocument('A=Point()\nc=Circle(A,2)\nP=Point(c)\ns=Slider(0,5)\nX=Intersect(c,Graph("y=0"))')
  document.beginPointMove(1).move({ x: 1 / 7, y: Math.PI / 4 })
  document.beginPointMove(3).move({ x: -1, y: 1 })
  document.beginSliderMove(4).move(3)
  const attributes = createAttributeStore()
  attributes.resolve([{ row: 1, name: 'A', kind: 'point' }])
  attributes.update(1, { ...attributes.rows.get(1), color: '#123456', label: 'Stored label' })
  const snapshot = { document: document.snapshot(), attributes: attributes.snapshot(),
    view: { center: { x: 1 / 3, y: -2 }, scale: 124.5 }, axesVisible: false }
  const history = createHistory(snapshot)
  const current = { ...snapshot, axesVisible: true }
  history.record(current)
  return { ...current, history: history.snapshot(), sliderPositions: new Map([[1, { x: 22, y: 75 }]]) }
}

test('new projects start with axes hidden', async () => {
  const store = await openProjectStorage(new IDBFactory(), memoryStorage())
  try {
    const project = await store.create('New drawing')
    assert.equal((await store.load(project.id)).axesVisible, false)
  } finally {
    store.close()
  }
})

test('legacy workspace migrates once with precision, appearance, view, sliders, and history intact', async () => {
  const factory = new IDBFactory(), local = memoryStorage(), state = workspace()
  local.setItem('geometryapp.workspace', encodeWorkspace(state))
  let store = await openProjectStorage(factory, local)
  const [project] = await store.list()
  assert.equal(project.name, 'My project')
  assert.equal(await store.activeId(), project.id)
  assert.deepEqual(await store.load(project.id), state)
  // Retain a legacy fallback, without resurrecting it after deleting the migrated project.
  assert.ok(local.getItem('geometryapp.workspace'))
  await store.remove(project.id)
  store.close()
  store = await openProjectStorage(factory, local)
  assert.deepEqual(await store.list(), [])
  assert.equal(await store.activeId(), undefined)
  store.close()
})

test('projects and copies remain independent through edits, rename, switching, and reopening', async () => {
  const factory = new IDBFactory(), local = memoryStorage(), state = workspace()
  let store = await openProjectStorage(factory, local)
  const preview = 'data:image/png;base64,AAAA'
  const first = await store.create('First', state, preview)
  const second = await store.create('Second')
  const copy = await store.copy(first.id)
  assert.equal(copy.name, 'First copy')
  assert.equal(copy.thumbnail, preview)
  assert.deepEqual(await store.load(copy.id), state)
  const edited = await store.load(copy.id)
  edited.document.named.get('A').x = 99
  edited.sliderPositions.get(1).x = 77
  edited.attributes.named.get('point:A').color = '#ffffff'
  await store.save(copy.id, edited, '')
  await store.rename(copy.id, '  Renamed  ')
  await store.activate(copy.id)
  store.close()
  store = await openProjectStorage(factory, local)
  assert.deepEqual(await store.load(first.id), state)
  assert.deepEqual(await store.load(second.id), emptyWorkspace())
  const restored = await store.load(copy.id)
  assert.deepEqual(restored.document, edited.document)
  assert.deepEqual(restored.attributes, edited.attributes)
  assert.deepEqual(restored.sliderPositions, edited.sliderPositions)
  assert.equal(restored.history.index, 2) // Saving a newer state retains it as the latest undo entry.
  assert.equal(await store.activeId(), copy.id)
  assert.equal((await store.list()).find(project => project.id === copy.id).name, 'Renamed')
  assert.equal((await store.list()).find(project => project.id === copy.id).thumbnail, preview)
  await store.remove(copy.id)
  assert.equal(await store.activeId(), undefined)
  assert.equal((await store.list()).length, 2)
  await assert.rejects(store.load(copy.id))
  store.close()
})

test('copies and new projects come first while saving, opening, renaming, and moving preserve order', async t => {
  const factory = new IDBFactory()
  let now = 100
  t.mock.method(Date, 'now', () => now)
  let store = await openProjectStorage(factory)
  const otherTab = await openProjectStorage(factory)
  const [older, newer] = await Promise.all([store.create('A'), otherTab.create('Z')])
  const copy = await otherTab.copy(older.id)
  assert.deepEqual((await store.list()).map(project => project.id), [copy.id, newer.id, older.id])

  now = 200
  const folder = await store.createFolder('Drawings')
  await store.activate(older.id)
  await store.save(older.id, workspace(), '')
  await store.rename(newer.id, 'A renamed drawing')
  await store.rename(older.id, 'Current drawing')
  await store.move(older.id, folder.id)
  await store.move(older.id)
  otherTab.close()
  store.close()

  store = await openProjectStorage(factory)
  const projects = await store.list()
  assert.deepEqual(projects.map(project => project.id), [copy.id, newer.id, older.id])
  assert.equal(projects[2].updatedAt, now)
  assert.equal(await store.activeId(), older.id)
  store.close()
})

test('rapid autosaves retain the newest recovery copy until its transaction commits', async () => {
  const local = memoryStorage(), store = await openProjectStorage(new IDBFactory(), local)
  const project = await store.create('Autosave')
  const first = emptyWorkspace(), second = workspace()
  const one = store.save(project.id, first, '')
  const two = store.save(project.id, second, '')
  assert.deepEqual(decodeWorkspace(JSON.parse(local.getItem('geometryapp.project-recovery')).raw), second)
  await one
  assert.ok(local.getItem('geometryapp.project-recovery'))
  await two
  assert.equal(local.getItem('geometryapp.project-recovery'), null)
  assert.deepEqual(await store.load(project.id), second)
  store.close()
})

test('an interrupted save recovers into its own project without changing other projects', async () => {
  const factory = new IDBFactory(), local = memoryStorage(), state = workspace()
  let store = await openProjectStorage(factory, local)
  const first = await store.create('First'), second = await store.create('Second')
  store.close()
  local.setItem('geometryapp.project-recovery', JSON.stringify({ id: first.id, raw: encodeWorkspace(state), thumbnail: '' }))
  store = await openProjectStorage(factory, local)
  assert.deepEqual(await store.load(first.id), state)
  assert.deepEqual(await store.load(second.id), emptyWorkspace())
  assert.equal(local.getItem('geometryapp.project-recovery'), null)
  store.close()
})

test('unavailable local storage does not prevent IndexedDB autosaves', async () => {
  const local = { getItem() { throw Error('Denied') }, setItem() { throw Error('Quota') } }
  const store = await openProjectStorage(new IDBFactory(), local)
  const project = await store.create('Working')
  await store.save(project.id, workspace(), '')
  assert.deepEqual(await store.load(project.id), workspace())
  await store.remove(project.id)
  store.close()
})

test('failed saves keep a recovery copy and do not recreate deleted projects', async () => {
  const local = memoryStorage(), store = await openProjectStorage(new IDBFactory(), local)
  const project = await store.create('Deleted')
  await store.remove(project.id)
  await assert.rejects(store.save(project.id, workspace(), ''))
  assert.ok(local.getItem('geometryapp.project-recovery'))
  assert.deepEqual(await store.list(), [])
  await assert.rejects(store.load(project.id))
  store.close()
})

test('full IndexedDB storage leaves interrupted edits readable for recovery and export', async () => {
  const factory = new IDBFactory(), local = memoryStorage(), state = workspace()
  let store = await openProjectStorage(factory, local)
  const project = await store.create('Full storage')
  store.close()
  local.setItem('geometryapp.project-recovery', JSON.stringify({ id: project.id, raw: encodeWorkspace(state), thumbnail: '' }))
  const fullFactory = {
    open(...args) {
      const opening = factory.open(...args)
      opening.addEventListener('success', () => {
        const database = opening.result
        const transaction = database.transaction.bind(database)
        database.transaction = (names, mode) => {
          if (mode === 'readwrite' && [...names].includes('workspaces')) throw new DOMException('Full', 'QuotaExceededError')
          return transaction(names, mode)
        }
      })
      return opening
    },
  }
  store = await openProjectStorage(fullFactory, local)
  assert.equal((await store.list()).length, 1)
  assert.deepEqual(await store.load(project.id), state)
  assert.ok(local.getItem('geometryapp.project-recovery'))
  store.close()
})

test('malformed recovery and legacy data do not block a valid library', async () => {
  const factory = new IDBFactory(), local = memoryStorage()
  local.setItem('geometryapp.workspace', '{broken')
  local.setItem('geometryapp.project-recovery', JSON.stringify({ id: 3, raw: 'invalid' }))
  let store = await openProjectStorage(factory, local)
  const valid = await store.create('Valid', workspace())
  store.close()
  local.setItem('geometryapp.project-recovery', JSON.stringify({ id: valid.id, raw: '{broken' }))
  store = await openProjectStorage(factory, local)
  assert.deepEqual(await store.load(valid.id), workspace())
  store.close()
})

test('geometry file serialization preserves state and rejects unsupported or invalid files', () => {
  const state = workspace()
  assert.deepEqual(decodeWorkspace(encodeWorkspace(state)), state)
  for (const raw of ['{}', '[]', '{broken', '{"version":999}',
    encodeWorkspace(state).replace('"scale":124.5', '"scale":null')]) {
    assert.throws(() => decodeWorkspace(raw))
  }
})

test('folders, nested projects, moves, and copies survive reopening without changing documents', async () => {
  const factory = new IDBFactory(), state = workspace()
  let store = await openProjectStorage(factory)
  const parent = await store.createFolder('  Triangles  ')
  const child = await store.createFolder('Circles', parent.id)
  const root = await store.create('Root', state)
  const nested = await store.create('Nested', state, '', child.id)
  const copy = await store.copy(nested.id)
  assert.equal(copy.folderId, child.id)
  await store.move(root.id, child.id)
  // Autosaves and renames preserve the folder; the workspace itself is unaffected.
  await store.save(root.id, state, '')
  await store.rename(root.id, 'Moved')
  await store.renameFolder(child.id, '  Incircles  ')
  await store.activate(root.id)
  store.close()
  store = await openProjectStorage(factory)
  assert.equal(await store.activeId(), root.id)
  assert.deepEqual((await store.listFolders()).map(f => [f.name, f.parentId]), [['Incircles', parent.id], ['Triangles', undefined]])
  assert.equal((await store.list()).find(p => p.id === root.id).folderId, child.id)
  for (const p of await store.list()) assert.deepEqual(await store.load(p.id), state)
  await store.move(root.id)
  assert.equal((await store.list()).find(p => p.id === root.id).folderId, undefined)
  store.close()
})

test('folders reject missing destinations and cannot delete projects or subfolders', async () => {
  const store = await openProjectStorage(new IDBFactory())
  const parent = await store.createFolder('Parent')
  const child = await store.createFolder('Child', parent.id)
  const p = await store.create('Preserved', workspace(), '', child.id)
  await assert.rejects(store.createFolder('Orphan', 'missing'), /Folder could not be found/)
  await assert.rejects(store.create('Orphan', undefined, '', 'missing'), /Folder could not be found/)
  await assert.rejects(store.move(p.id, 'missing'), /Folder could not be found/)
  await assert.rejects(store.removeFolder(parent.id), /Folder must be empty/)
  await assert.rejects(store.removeFolder(child.id), /Folder must be empty/)
  assert.equal((await store.list()).length, 1)
  assert.deepEqual(await store.load(p.id), workspace())
  await store.move(p.id)
  await store.removeFolder(child.id)
  await store.removeFolder(parent.id)
  assert.deepEqual(await store.listFolders(), [])
  assert.equal((await store.list()).length, 1)
  store.close()
})

test('upgrading an existing project database keeps documents, previews, and the active project at the root', async () => {
  const factory = new IDBFactory(), state = workspace()
  const legacy = { id: 'existing', name: 'Existing', updatedAt: 100, thumbnail: 'data:image/png;base64,AAAA' }
  await new Promise((resolve, reject) => {
    const opening = factory.open('geometryapp.projects', 1)
    opening.onupgradeneeded = () => {
      const database = opening.result
      database.createObjectStore('projects', { keyPath: 'id' }).add(legacy)
      database.createObjectStore('workspaces').add(encodeWorkspace(state), legacy.id)
      const settings = database.createObjectStore('settings')
      settings.put(legacy.id, 'active')
      settings.put(true, 'migrated')
    }
    opening.onsuccess = () => { opening.result.close(); resolve() }
    opening.onerror = () => reject(opening.error)
  })
  const store = await openProjectStorage(factory)
  assert.deepEqual(await store.list(), [{ ...legacy, order: 1 }])
  assert.deepEqual(await store.listFolders(), [])
  assert.equal(await store.activeId(), legacy.id)
  assert.deepEqual(await store.load(legacy.id), state)
  await store.createFolder('New folder')
  assert.equal((await store.listFolders()).length, 1)
  store.close()
})

test('upgrading a library with folders preserves its prior project order, including date ties', async () => {
  const factory = new IDBFactory()
  await new Promise((resolve, reject) => {
    const opening = factory.open('geometryapp.projects', 2)
    opening.onupgradeneeded = () => {
      const database = opening.result
      const projects = database.createObjectStore('projects', { keyPath: 'id' })
      const workspaces = database.createObjectStore('workspaces')
      database.createObjectStore('settings').put(true, 'migrated')
      database.createObjectStore('folders', { keyPath: 'id' }).add({ id: 'folder', name: 'Drawings' })
      for (const [id, name, updatedAt] of [['a', 'Zeta', 100], ['b', 'Alpha', 100], ['c', 'Middle', 200]]) {
        projects.add({ id, name, updatedAt, thumbnail: '', folderId: 'folder' })
        workspaces.add(encodeWorkspace(emptyWorkspace()), id)
      }
    }
    opening.onsuccess = () => { opening.result.close(); resolve() }
    opening.onerror = () => reject(opening.error)
  })
  const store = await openProjectStorage(factory)
  assert.deepEqual((await store.list()).map(project => project.id), ['c', 'b', 'a'])
  await store.rename('a', 'A new name')
  await store.save('b', workspace(), '')
  const copy = await store.copy('a')
  assert.equal(copy.folderId, 'folder')
  assert.deepEqual((await store.list()).map(project => project.id), [copy.id, 'c', 'b', 'a'])
  assert.deepEqual(await store.listFolders(), [{ id: 'folder', name: 'Drawings' }])
  store.close()
})

test('project appearance survives copies and file transfers while older documents stay eligible for Classic defaults', async () => {
  const { appearancePresets } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))
  const store = await openProjectStorage(new IDBFactory(), memoryStorage())
  try {
    const state = emptyWorkspace(appearancePresets.Sketch)
    const project = await store.create('Sketch drawing', state)
    state.appearance.labelSize = 22
    const restored = await store.load(project.id)
    assert.deepEqual(restored.appearance, appearancePresets.Sketch)
    assert.deepEqual(decodeWorkspace(encodeWorkspace(restored)).appearance, appearancePresets.Sketch)
    const copy = await store.copy(project.id)
    assert.deepEqual((await store.load(copy.id)).appearance, appearancePresets.Sketch)
    const legacy = emptyWorkspace()
    delete legacy.appearance
    assert.equal(decodeWorkspace(encodeWorkspace(legacy)).appearance, undefined)
    const invalid = JSON.parse(encodeWorkspace(restored))
    invalid.appearance.labelSize = -10
    assert.throws(() => decodeWorkspace(JSON.stringify(invalid)), /appearance/)
  } finally { store.close() }
})
