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

test('app interactions use in-app forms instead of native browser prompts, confirmations, or alerts', () => {
  const violations = [], names = new Set(['prompt', 'confirm', 'alert'])
  for (const entry of readdirSync(root, { recursive: true }).filter(file => file.endsWith('.ts'))) {
    const source = ts.createSourceFile(entry, readFileSync(resolve(root, entry), 'utf8'), ts.ScriptTarget.Latest, true)
    function visit(node) {
      if (ts.isCallExpression(node)) {
        const expression = node.expression
        const bare = ts.isIdentifier(expression) && names.has(expression.text)
        const global = ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression) ? expression.expression : undefined
        const name = ts.isPropertyAccessExpression(expression) ? expression.name.text :
          ts.isElementAccessExpression(expression) && expression.argumentExpression && ts.isStringLiteral(expression.argumentExpression) ? expression.argumentExpression.text : undefined
        if (bare || name && names.has(name) && global && ts.isIdentifier(global) && ['window', 'globalThis', 'self'].includes(global.text)) {
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
          violations.push(`${entry}:${line}: ${expression.getText(source)}`)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  assert.deepEqual(violations, [])
})

test('app UI descriptions use shared tooltips instead of native title attributes', () => {
  const violations=[]
  for(const entry of readdirSync(resolve(root,'ui'),{recursive:true}).filter(file=>file.endsWith('.ts'))){
    const file=resolve(root,'ui',entry),source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
    const visit=node=>{
      if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isPropertyAccessExpression(node.left)&&node.left.name.text==='title'&&
        !(ts.isStringLiteral(node.right)&&node.right.text==='')) violations.push(relative(root,file))
      ts.forEachChild(node,visit)
    };visit(source)
  }
  assert.deepEqual(violations,[])
  assert.doesNotMatch(readFileSync(resolve('index.html'),'utf8'),/\stitle="/)
})
