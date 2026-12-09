/* Focused test entry point; npm test remains the full suite used by CI. */
import { execFileSync, spawnSync } from 'node:child_process'
import { testGraph, selectTests } from './test-selection.mjs'

try {
  const args = process.argv.slice(2)
  let area, base, changed, list = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--list') list = true
    else if (args[i] === '--area') { area = args[++i]; if (!area) throw new Error('Pass a test area after --area.') }
    else if (args[i] === '--base') { base = args[++i]; if (!base) throw new Error('Pass a Git revision after --base.') }
    else if (args[i] === '--files') {
      changed = []
      while (args[i + 1] && !args[i + 1].startsWith('--')) changed.push(args[++i].replace(/^\.\//, ''))
      if (!changed.length) throw new Error('Pass source or test paths after --files.')
    } else throw new Error(`Unknown option: ${args[i]}`)
  }
  if (!changed && !area) {
    const names = command => execFileSync('git', command, { encoding: 'utf8' }).split('\0').filter(Boolean)
    changed = [...new Set([...names(['diff', '--name-only', '-z', base ?? 'HEAD', '--']),
      ...names(['ls-files', '--others', '--exclude-standard', '-z'])])]
  }
  const graph = testGraph(), tests = [...graph.keys()].filter(file => /^tests\/[^/]+\.test\.mjs$/.test(file)).sort()
  const plan = selectTests(tests, graph, changed ?? [], area)
  console.log(`${plan.reason}\nSelected ${plan.files.length} of ${tests.length} test files.`)
  if (list) console.log(plan.files.join('\n'))
  if (!list && plan.files.length) {
    const result = spawnSync(process.execPath, ['--max-old-space-size=256', '--test', '--test-concurrency=1', ...plan.files], { stdio: 'inherit' })
    if (result.error) throw result.error
    process.exitCode = result.status ?? 1
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
