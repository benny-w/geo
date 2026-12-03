/* Keep core dependency directions intact as new features add modules. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'

const root = resolve('src')
const layers = {
  geometry: ['geometry'],
  language: ['language', 'geometry', 'errors.ts', 'utils'],
  document: ['document', 'language', 'geometry', 'errors.ts', 'utils'],
  presentation: ['presentation', 'document', 'language', 'geometry', 'errors.ts', 'utils'],
}

for (const [layer, allowed] of Object.entries(layers)) {
  test(`${layer} imports stay within its architectural dependencies, including type imports`, () => {
    const violations = []
    const directory = resolve(root, layer)
    for (const entry of readdirSync(directory, { recursive: true }).filter(file => file.endsWith('.ts'))) {
      const file = resolve(directory, entry)
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
      function visit(node) {
        const specifier = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) ? node.moduleSpecifier :
          ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal :
          ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0] : undefined
        if (specifier && ts.isStringLiteral(specifier)) {
          const target = specifier.text
          const dependency = relative(root, resolve(dirname(file), target.endsWith('.ts') ? target : `${target}.ts`)).split(sep)[0]
          if (!target.startsWith('.') || !allowed.includes(dependency)) {
            violations.push(`${relative(root, file)} imports ${target}`)
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
    assert.deepEqual(violations, [])
  })
}
