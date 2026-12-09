/* Select regression files through source and fixture dependencies, with conservative fallbacks. */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, posix } from 'node:path'
import ts from 'typescript'

export const testAreas = {
  geometry: ['src/geometry/'], language: ['src/language/'], document: ['src/document/'],
  canvas: ['src/canvas/'], ui: ['src/ui/'], settings: ['src/settings/'],
  storage: ['src/projects.ts', 'src/project-storage.ts', 'src/workspace-storage.ts'],
  restrictions: ['src/restriction-tools.ts', 'src/language/restriction', 'src/geometry/restriction',
    'src/geometry/joint-', 'src/geometry/idle-', 'src/language/configuration', 'src/geometry/configuration'],
  styles: ['src/style.css', 'src/ui/controls.css'],
}

export function sourceReferences(file, source, files) {
  const references = new Set()
  function resolve(candidate) {
    for (const name of [candidate, `${candidate}.ts`, `${candidate}.mjs`, `${candidate}/index.ts`]) {
      if (files.has(name)) { references.add(name); break }
    }
  }
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  function visit(node) {
    if (ts.isStringLiteralLike(node)) {
      const value = node.text
      if (/^\.{1,2}\//.test(value)) resolve(posix.normalize(posix.join(dirname(file), value)))
      else if (/^\/?(?:src|tests|public)\//.test(value) || value === 'index.html') resolve(value.replace(/^\//, ''))
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  if (file.endsWith('.css')) {
    for (const match of source.matchAll(/@import\s+['"]([^'"]+)['"]/g)) resolve(posix.normalize(posix.join(dirname(file), match[1])))
  }
  return references
}

export function testGraph(root = '.') {
  const paths = ['src', 'tests', 'scripts'].flatMap(folder => existsSync(`${root}/${folder}`)
    ? readdirSync(`${root}/${folder}`, { recursive: true }).map(name => `${folder}/${name}`) : [])
  const files = new Set([...paths.filter(file => /\.(?:ts|mjs|css)$/.test(file)), 'index.html'])
  const graph = new Map()
  for (const file of files) {
    if (existsSync(`${root}/${file}`)) graph.set(file, sourceReferences(file, readFileSync(`${root}/${file}`, 'utf8'), files))
  }
  return graph
}

export function dependencyClosure(file, graph) {
  const found = new Set(), pending = [file]
  while (pending.length) {
    const next = pending.pop()
    if (found.has(next)) continue
    found.add(next)
    pending.push(...(graph.get(next) ?? []))
  }
  return found
}

export function selectTests(tests, graph, changed, area) {
  const closures = new Map(tests.map(file => [file, dependencyClosure(file, graph)]))
  const inArea = (file, name) => [...closures.get(file)].some(dependency => testAreas[name].some(prefix => dependency.startsWith(prefix)))
  if (area) {
    if (!(area in testAreas)) throw new Error(`Unknown test area: ${area}. Choose ${Object.keys(testAreas).join(', ')}.`)
    return { files: tests.filter(file => inArea(file, area)), reason: `Area: ${area} (including integration dependencies)` }
  }
  const relevant = changed.filter(file => !/\.md$/.test(file) && !file.startsWith('docs/') && !['AGENTS.md', '.gitignore'].includes(file))
  if (!relevant.length) return { files: [], reason: 'Only documentation changed, or the working tree is clean.' }
  const full = relevant.some(file => /^(?:package(?:-lock)?\.json|tsconfig[^/]*\.json|vite\.config\.|src\/main\.ts|scripts\/|\.github\/)/.test(file) ||
    file === 'tests/helpers/load-source.mjs' || !graph.has(file))
  if (full) return { files: tests, reason: 'Full suite: shared configuration, test tooling, or an unclassified runtime file changed.' }
  const files = tests.filter(file => relevant.some(change => closures.get(file).has(change)) ||
    relevant.includes('index.html') && inArea(file, 'ui') || file === 'tests/architecture.test.mjs')
  if (!files.length) return { files: tests, reason: 'Full suite: no dependency match was found for the changed runtime files.' }
  return { files, reason: 'Changed files and all tests that depend on them, including shared fixtures.' }
}
