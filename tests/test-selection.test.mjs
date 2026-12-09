/* Focused selection must include callers, fixtures, new tests, and conservative full fallbacks. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dependencyClosure, selectTests, sourceReferences, testGraph } from '../scripts/test-selection.mjs'

const tests = ['tests/geometry.test.mjs', 'tests/dialog.test.mjs', 'tests/app.test.mjs', 'tests/architecture.test.mjs']
const graph = new Map([
  [tests[0], new Set(['src/geometry/metric.ts'])],
  [tests[1], new Set(['src/ui/dialog.ts'])],
  [tests[2], new Set(['tests/helpers/app.mjs'])],
  [tests[3], new Set()],
  ['tests/helpers/app.mjs', new Set(['src/app.ts'])],
  ['src/app.ts', new Set(['src/ui/dialog.ts', 'src/geometry/metric.ts'])],
  ['src/ui/dialog.ts', new Set(['src/ui/field.ts'])],
  ['src/ui/field.ts', new Set()], ['src/geometry/metric.ts', new Set()],
  ['src/ui/controls.css', new Set()], ['index.html', new Set()],
])

test('a changed field includes its component and app integration callers through fixtures', () => {
  assert.deepEqual(selectTests(tests, graph, ['src/ui/field.ts']).files, [tests[1], tests[2], tests[3]])
  assert.deepEqual(selectTests(tests, graph, ['tests/dialog.test.mjs']).files, [tests[1], tests[3]])
  assert.deepEqual(selectTests(tests, graph, [], 'ui').files, [tests[1], tests[2]])
  assert.ok(dependencyClosure(tests[2], graph).has('src/geometry/metric.ts'))
})

test('documentation skips tests, while infrastructure, deletions, and unknown runtime files use the full suite', () => {
  assert.deepEqual(selectTests(tests, graph, ['README.md', 'AGENTS.md', 'docs/app-flows.md']).files, [])
  for (const file of ['package.json', 'package-lock.json', 'scripts/test-selection.mjs', 'tsconfig.core.json',
    'src/main.ts', 'tests/helpers/load-source.mjs', 'src/deleted.ts', 'public/demo.geometry']) {
    assert.deepEqual(selectTests(tests, graph, [file]).files, tests, file)
  }
  assert.throws(() => selectTests(tests, graph, [], 'typo'), /Unknown test area/)
})

test('HTML changes include UI integration and architecture checks', () => {
  assert.deepEqual(selectTests(tests, graph, ['index.html']).files, [tests[1], tests[2], tests[3]])
})

test('references include TypeScript imports, moduleUrl calls, asset reads, and CSS imports', () => {
  const files = new Set(['src/ui/field.ts', 'tests/helpers/app.mjs', 'index.html', 'src/ui/controls.css'])
  assert.deepEqual([...sourceReferences('tests/dialog.test.mjs', `
    import './helpers/app.mjs';
    await import(moduleUrl('src/ui/field.ts'));
    readFileSync(new URL('../index.html', import.meta.url));
  `, files)].sort(), ['index.html', 'src/ui/field.ts', 'tests/helpers/app.mjs'])
  assert.ok(sourceReferences('src/style.css', "@import './ui/controls.css';", files).has('src/ui/controls.css'))
})

test('real component CSS changes select the style pipeline without running geometry suites', () => {
  const current = testGraph(), all = [...current.keys()].filter(file => /^tests\/[^/]+\.test\.mjs$/.test(file))
  const plan = selectTests(all, current, ['src/ui/settings/settings.css'])
  assert.ok(plan.files.includes('tests/styles.test.mjs'))
  assert.ok(plan.files.includes('tests/architecture.test.mjs'))
  assert.ok(plan.files.length < all.length / 4)
  const ui = selectTests(all, current, ['src/ui/projects/index.ts'])
  assert.ok(ui.files.includes('tests/projects-ui.test.mjs'))
  assert.ok(ui.files.includes('tests/styles.test.mjs'))
})
