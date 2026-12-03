/* Bundled demos are validated and installed once without replacing user projects. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import { moduleUrl } from './helpers/load-source.mjs'

const { loadDemoProjects } = await import(moduleUrl('src/demo-projects.ts'))
const { openProjectStorage, emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { decodeWorkspace, encodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const names = ['2026 IMO P2', '2010 ISL G7', '2025 ISL G8']
const demos = () => names.map(name => ({ name, state: decodeWorkspace(readFileSync(`public/demos/${name}.geometry`, 'utf8')) }))

test('bundled demos load under root and subdirectory hosting and restore complete, error-free diagrams', async t => {
  let base
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.signal, controller.signal)
    assert.ok(url.startsWith(`${base}demos/`))
    const name = decodeURIComponent(url.slice(`${base}demos/`.length))
    assert.ok(names.some(value => `${value}.geometry` === name))
    return new Response(readFileSync(`public/demos/${name}`, 'utf8'))
  })
  for (base of ['/', '/geometryapp/']) {
    const loaded = await loadDemoProjects(base, controller.signal)
    assert.deepEqual(loaded.map(demo => demo.name), names)
    assert.deepEqual(loaded, demos())
    for (const { state } of loaded) {
      assert.equal(state.history, undefined)
      assert.equal(state.document.images.length, 1)
      assert.ok(state.document.images[0].source.startsWith('data:image/'))
      assert.ok(state.attributes.named.size > 0)
      const document = createDocument()
      document.restore(state.document)
      assert.deepEqual(document.result.errors, [])
      assert.ok(document.result.graphs.length > 20)
    }
  }
})

test('editing, renaming, and deleting installed demos survive reloads without downloading or reinstalling', async () => {
  const factory = new IDBFactory()
  let store = await openProjectStorage(factory)
  try {
    await store.installDemos(async () => demos())
    const projects = await store.list()
    assert.equal(projects.length, 3)
    for (const project of projects) {
      assert.deepEqual(await store.load(project.id), demos().find(demo => demo.name === project.name).state)
    }
    const [edited, renamed, removed] = projects
    const state = await store.load(edited.id)
    state.document.source = 'A=(123,456)'
    await store.save(edited.id, state, '')
    await store.rename(renamed.id, 'My version')
    await store.remove(removed.id)
    await store.activate(edited.id)
    store.close()
    store = await openProjectStorage(factory)
    await store.installDemos(() => { assert.fail('Installed demos must not download again') })
    assert.equal((await store.list()).length, 2)
    assert.deepEqual(await store.load(edited.id), state)
    assert.equal((await store.list()).find(project => project.id === renamed.id).name, 'My version')
    assert.equal(await store.activeId(), edited.id)
    for (const project of await store.list()) await store.remove(project.id)
    await store.installDemos(() => { assert.fail('Deleting all projects must not resurrect demos') })
    assert.deepEqual(await store.list(), [])
  } finally { store.close() }
})

test('demos preserve existing projects with matching names, folders, and the active selection', async () => {
  const store = await openProjectStorage(new IDBFactory())
  try {
    const folder = await store.createFolder('My diagrams')
    const state = emptyWorkspace()
    state.document.source = 'A=(7,8)'
    const existing = await store.create(names[0], state, '', folder.id)
    await store.activate(existing.id)
    await store.installDemos(async () => demos())
    assert.equal((await store.list()).length, 4)
    assert.deepEqual((await store.list()).find(project => project.id === existing.id), existing)
    assert.deepEqual(await store.load(existing.id), state)
    assert.equal(await store.activeId(), existing.id)
    assert.deepEqual(await store.listFolders(), [folder])
  } finally { store.close() }
})

test('legacy workspace migration happens before demo installation and keeps its active project', async () => {
  const state = emptyWorkspace()
  state.document.source = 'A=Point()'
  const local = { getItem: key => key === 'geometryapp.workspace' ? encodeWorkspace(state) : null }
  const store = await openProjectStorage(new IDBFactory(), local)
  try {
    const active = await store.activeId()
    await store.installDemos(async () => demos())
    assert.equal((await store.list()).length, 4)
    assert.equal(await store.activeId(), active)
    assert.deepEqual(await store.load(active), state)
  } finally { store.close() }
})

test('simultaneous first visits in separate tabs install only one set of demos', async () => {
  const factory = new IDBFactory()
  const first = await openProjectStorage(factory)
  const second = await openProjectStorage(factory)
  try {
    // Both tabs reach the download before either is allowed to commit.
    let count = 0, release
    const ready = new Promise(resolve => { release = resolve })
    const load = async () => { if (++count === 2) release(); await ready; return demos() }
    await Promise.all([first.installDemos(load), second.installDemos(load)])
    assert.equal(count, 2)
    assert.equal((await first.list()).length, 3)
    assert.deepEqual(await first.list(), await second.list())
  } finally { first.close(); second.close() }
})

test('failed downloads and invalid demo files leave no partial installation and can be retried', async t => {
  const store = await openProjectStorage(new IDBFactory())
  let failure = 'http'
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('2010')) return failure === 'http' ? new Response('Unavailable', { status: 503 }) : new Response('{}')
    return new Response(readFileSync(`public${decodeURIComponent(url)}`, 'utf8'))
  })
  try {
    for (failure of ['http', 'invalid']) {
      await assert.rejects(store.installDemos(() => loadDemoProjects('/')))
      assert.deepEqual(await store.list(), [])
    }
    await store.installDemos(async () => demos())
    assert.equal((await store.list()).length, 3)
  } finally { store.close() }
})
