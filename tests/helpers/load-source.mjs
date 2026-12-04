/*
 * Loads TypeScript modules in Node tests without a separate build.
 * moduleUrl() transpiles each source once to a temporary module file. File URLs
 * keep shared dependencies shared instead of recursively embedding their source.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { createRequire } from 'node:module'

// Load the small pure TS modules in Node without adding a test dependency.
const modules = new Map()
let directory
process.once('exit', () => { if (directory) rmSync(directory, { recursive: true, force: true }) })
export function moduleUrl(file) {
  file = resolve(file)
  if (!modules.has(file)) {
    directory ??= mkdtempSync(join(tmpdir(), 'geometryapp-tests-'))
    const outputFile = join(directory, `${modules.size}-${basename(file, '.ts')}.mjs`)
    const url = pathToFileURL(outputFile).href
    modules.set(file, url)
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
    })
    const source = outputText.replace(/from (['"])([^'"]+)\1/g, (_, quote, specifier) => {
      const dependency = specifier.startsWith('.') ? moduleUrl(resolve(dirname(file), `${specifier}.ts`)) :
        pathToFileURL(createRequire(file).resolve(specifier)).href
      return `from ${quote}${dependency}${quote}`
    })
    writeFileSync(outputFile, source)
  }
  return modules.get(file)
}
