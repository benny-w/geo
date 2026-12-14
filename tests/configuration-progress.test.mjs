/* Search-budget progress and asynchronous sidebar completion/cancellation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
const { configurationSearch } = await import(moduleUrl('src/geometry/configuration-search.ts'))
const { createConfigurationWizard } = await import(moduleUrl('src/ui/configuration/index.ts'))

function emit(target, type) { target.dispatchEvent(new Event(type, { cancelable: true })) }
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

function sidebar(t) {
  const dom = editorFixture(), pending = []
  const wizard = createConfigurationWizard(dom.wizard, dom.wizardToggle, {
    open() {}, pointReferences: () => [], choose() { return true },
    search(source, symmetries, cancelled, progress) {
      return new Promise((resolve, reject) => pending.push({ resolve, reject, cancelled, progress }))
    },
  })
  t.after(() => wizard.dispose())
  emit(dom.wizardToggle, 'click')
  return { ...dom, pending, dispose: wizard.dispose,
    start() { dom.wizardInput.value = 'A.x==1'; emit(dom.wizardForm, 'submit'); return pending.at(-1) },
  }
}

test('progress is monotonic and finishes for either search-budget limit', async () => {
  for (const options of [{ restarts: 3, maxEvaluations: 5000 }, { restarts: 64, maxEvaluations: 8 }]) {
    const progress = []
    await configurationSearch(2, () => [{ value: 1, relation: 'equal' }], () => false,
      { ...options, onProgress: fraction => progress.push(fraction) })
    assert.equal(progress[0], 0)
    assert.equal(progress.at(-1), 1)
    assert.ok(progress.some(value => value > 0 && value < 1))
    assert.ok(progress.every((value, i) => value >= 0 && value <= 1 && (!i || value > progress[i - 1])))
  }
})

test('early success completes progress; cancellation never reports completion', async () => {
  const success = []
  await configurationSearch(1, () => [{ value: 0, relation: 'equal' }], () => true,
    { limit: 1, onProgress: value => success.push(value) })
  assert.equal(success[0], 0)
  assert.equal(success.at(-1), 1)
  let cancelled = false
  const progress = []
  await configurationSearch(2, () => [{ value: 1, relation: 'equal' }], () => false, {
    maxEvaluations: 20, onProgress: value => progress.push(value), cancelled: () => cancelled,
    async yieldControl() { if (progress.at(-1) > 0) cancelled = true },
  })
  assert.ok(cancelled)
  assert.ok(progress.at(-1) > 0 && progress.at(-1) < 1)
})

test('the sidebar shows progress through verification and explicitly reports an empty search', async t => {
  const app = sidebar(t)
  const first = app.start()
  assert.equal(app.wizardProgress.hidden, false)
  assert.equal(app.wizardProgress.value, 0)
  first.progress(0.4)
  assert.equal(app.wizardProgress.value, 0.4)
  first.progress(0.2)
  assert.equal(app.wizardProgress.value, 0.4)
  first.progress(1)
  assert.ok(app.wizardProgress.value < 1, 'verification must finish before displaying completion')
  first.resolve(0)
  await settle()
  assert.equal(app.wizardProgress.value, 1)
  assert.equal(app.wizardStatus.textContent, 'No configurations found.')
  const second = app.start()
  assert.equal(app.wizardProgress.value, 0)
  second.progress(0.5)
  first.progress(0.9)
  assert.equal(app.wizardProgress.value, 0.5, 'an older search cannot overwrite the new progress')
  second.resolve(2)
  await settle()
  assert.equal(app.wizardProgress.value, 1)
  assert.equal(app.wizardStatus.textContent, '2 configurations')
  assert.equal(app.wizardResults.children.length, 2)
})

test('stopping and disposal hide progress and ignore late reports or empty-search results', async t => {
  const app = sidebar(t)
  const stopped = app.start()
  stopped.progress(0.5)
  emit(app.wizardForm, 'submit')
  assert.ok(stopped.cancelled())
  stopped.progress(0.9)
  stopped.resolve(0)
  await settle()
  assert.equal(app.wizardProgress.hidden, true)
  assert.equal(app.wizardProgress.value, 0)
  assert.equal(app.wizardStatus.textContent, '')
  const disposed = app.start()
  app.dispose()
  disposed.progress(0.7)
  disposed.resolve(0)
  await settle()
  assert.equal(app.wizardProgress.hidden, true)
  assert.equal(app.wizardProgress.value, 0)
  assert.equal(app.wizardStatus.textContent, '')
})

test('a search failure hides partial progress and retains its diagnostic', async t => {
  const app = sidebar(t)
  const pending = app.start()
  pending.progress(0.4)
  pending.reject(new Error('Search failed.'))
  await settle()
  assert.equal(app.wizardProgress.hidden, true)
  assert.equal(app.wizardStatus.textContent, 'Search failed.')
  assert.equal(app.wizard.attributes['aria-busy'], 'false')
})
