/* Exercise Vite's development pipeline for component styles and bundled math fonts. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { createServer } from 'vite'

test('startup styles load in development with hot reload and resolvable LaTeX fonts', async t => {
  const server = await createServer({
    configFile: false,
    base: '/geo/',
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  t.after(() => server.close())
  const entry = await server.transformRequest('/src/main.ts')
  const imports = [...entry.code.matchAll(/import "([^"\n]+\.css)";/g)].map(match => match[1].replace(/^\/geo\//, '/'))
  const styles = await Promise.all(imports.map(async url => ({ url, result: await server.transformRequest(url) })))
  const compiled = styles.map(style => style.result.code).join('\n')
  assert.match(compiled, /\.canvas-panel/)
  assert.match(compiled, /\.canvas-comment/)
  assert.match(compiled, /\.renaming-object/)
  assert.match(compiled, /\.katex-display/)
  for (const style of styles) {
    assert.match(style.result.code, /import\.meta\.hot\.accept\(/, style.url)
  }
  const mathStyles = styles.find(style => style.result.code.includes('font-family:KaTeX_AMS'))
  assert.ok(mathStyles, 'LaTeX font styles load with the app')
  const css = await server.transformRequest(`${mathStyles.url}?direct`)
  const font = css.code.match(/url\((\/geo\/[^)]+\.woff2)\)/)
  assert.ok(font, 'Vite resolves LaTeX font URLs under the deployment base')
  assert.ok((await readFile(resolve(font[1].slice('/geo/'.length)))).length > 0)
})
