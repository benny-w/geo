/* Readable native geometry, layout, layer order, identifiers, and real compiler coverage. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { moduleUrl } from './helpers/load-source.mjs'

const { asymptoteSource, exportObjects, asymptoteObjects } = await import(moduleUrl('src/canvas/asymptote/source.ts'))
const { asyString, texLabel } = await import(moduleUrl('src/canvas/asymptote/text.ts'))
const { drawLabels, labelLayouts } = await import(moduleUrl('src/canvas/rendering/labels.ts'))
const { initialUnitSize, exportLabelOptions, defaultAsymptoteAxes } = await import(moduleUrl('src/presentation/asymptote.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { appearancePresets } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const view = { center: { x: 0, y: 0 }, scale: 50, width: 800, height: 600 }
const settings = { unitSizeCm: 1.25, fontSizePt: 12, labelSizes: {}, automatic: false }

function measureContext() {
  const stack = []
  return {
    font: '14px "Geometry Labels", serif', textAlign: 'left', textBaseline: 'bottom',
    save() { stack.push({ font: this.font, textAlign: this.textAlign, textBaseline: this.textBaseline }) },
    restore() { Object.assign(this, stack.pop()) },
    measureText(text) {
      const size = parseFloat(this.font), width = text.length * size / 2
      const baseline = this.textBaseline === 'bottom' ? size * 0.2 : 0
      return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width,
        actualBoundingBoxAscent: size * 0.7 + baseline, actualBoundingBoxDescent: size * 0.1 - baseline }
    },
  }
}
function scene(source, symbolic = false) {
  const doc = createDocument(source)
  assert.deepEqual(doc.result.errors, [])
  const frames = new Map(doc.placementCurves.map(curve => [curve.equation, curve.parameterization]))
  return { view, ...(symbolic ? { program: { lines: doc.programLines, result: doc.result } } : {}),
    objects: doc.result.graphs.map(graph => ({ ...graph, parameterization: frames.get(graph.equation) })) }
}
const exportSource = (source, options = settings) => asymptoteSource(measureContext(), scene(source, options.symbolic), options)

function drawingCommands(source) {
  const pens = new Map([...source.matchAll(/^pen (\w+) = ([^;]+);$/gm)].map(match => [match[1], match[2]]))
  const drawing = source.slice(source.indexOf('// Drawing'))
  return drawing.split('\n').map(line => {
    const command = line.replace(/; \/\/.*$/, ';')
    return command.replace(/\b[A-Za-z_]\w*\b/g, name => {
      const expression = pens.get(name)
      return expression && !expression.startsWith('rgb(') ? expression : name
    })
  }).join('\n')
}

test('angle caption precision fits its picking bounds and reaches the export unchanged', () => {
  for (const [digits, caption] of [[0, '27'], [2, '26.57'], [8, '26.56505118'], [15, '26.565051177077990']]) {
    const drawing = scene('a=Angle((1,0),(0,0),(2,1))')
    drawing.objects[0].attributes = { ...defaultAttributes, decimalPlaces: digits }
    const ctx = measureContext()
    const [layout] = labelLayouts(ctx, view, drawing.objects)
    assert.equal(layout.text, `${caption}°`)
    assert.ok(layout.bounds.right - layout.bounds.left >= ctx.measureText(layout.text).width)
    assert.ok(asymptoteSource(ctx, drawing, settings).includes(`${caption}{}^{\\circ}`))
  }
})

test('equality marks export alongside their segments and angles with solid decoration strokes', () => {
  const drawing = scene('s=Segment((-2,0),(2,0))\na=Angle((1,0),(0,0),(0,1))')
  drawing.objects = drawing.objects.map((object, i) => ({ ...object, attributes: {
    ...defaultAttributes, markerStyle: i ? 'arcs' : 'crosses', markerCount: 3,
    markerSize: 12, lineStyle: 'dashed', labelVisible: false,
  } }))
  const source = asymptoteSource(measureContext(), drawing, settings)
  const strokes = drawingCommands(source).split('\n').filter(line => line.startsWith('draw('))
  assert.equal(strokes.length, 10, 'one segment, six cross strokes, and three angle arcs')
  assert.equal(strokes.filter(line => line.includes('linetype(')).length, 2)
  assert.equal((source.match(/^path a(?:_\d+)? = arc\(/gm) ?? []).length, 3)
  const preview = asymptoteObjects(drawing.objects, { ...settings, appearance: appearancePresets.Sketch })
  assert.deepEqual(preview.map(object => object.attributes.markerStyle), ['crosses', 'arcs'])
  const segment = scene('s=Segment((-2,0),(2,0))')
  segment.objects[0].attributes = { ...defaultAttributes, markerStyle: 'ticks', markerSize: 12, labelVisible: false }
  const marked = asymptoteSource(measureContext(), segment, settings)
  assert.match(marked, /draw\(\(0, -0\.127\)--\(0, 0\.127\),/, 'the 9 bp tick stays centered on the supporting line')
})

test('exported dot diameters and stroke widths have fixed physical sizes across camera zoom and unitsize',()=>{
 const drawing=scene('A=(0,0)\nB=(3,0)\ng=Line(A,B)')
 const original=structuredClone(drawing)
 for(const scale of [20,60,150])for(const unitSizeCm of [0.5,1.5875,3]) {
  const options={...settings,unitSizeCm,pointScale:1.5,strokeScale:0.5}
  const source=asymptoteSource(measureContext(),{...drawing,view:{...view,scale}},options)
  assert.match(source,/real px = 0.75pt;/)
  assert.match(drawingCommands(source),/dotLabel\([^\n]+linewidth\(12\*px\)/)
  assert.match(source,/draw\([^\n]+linewidth\(1\*px\)/)
  const preview=asymptoteObjects(drawing.objects,options,scale)
  const pointsPerPixel=unitSizeCm*72/2.54/scale
  assert.ok(Math.abs(preview[0].attributes.size*pointsPerPixel-9)<1e-12)
  assert.ok(Math.abs(preview[2].attributes.thickness*pointsPerPixel-0.75)<1e-12)
 }
 assert.deepEqual(drawing,original)
})

test('dotted curves export the denser spacing in fixed physical pixels across zoom, unitsize, and stroke scaling', () => {
  const drawing = scene('Segment((-2,0),(2,0))\nCircle((0,0),1)\nAngle((1,0),(0,0),(0,1))')
  drawing.objects = drawing.objects.map(object => ({ ...object,
    attributes: { ...defaultAttributes, lineStyle: 'dotted', labelVisible: false },
  }))
  for (const [strokeScale, spacing] of [[0.5, 2], [1, 3], [2, 5]]) {
    for (const scale of [20, 150]) for (const unitSizeCm of [0.5, 3]) {
      const source = asymptoteSource(measureContext(), { ...drawing, view: { ...view, scale } }, { ...settings, unitSizeCm, strokeScale })
      assert.match(source, /real px = 0.75pt;/)
      const patterns = [...drawingCommands(source).matchAll(/linetype\(new real\[\] \{([^}]+)\}, scale=false, adjust=false\)/g)]
      assert.deepEqual(patterns.map(match => match[1]), Array(3).fill(`0*px, ${spacing}*px`))
    }
  }
})

test('temporary appearance presets retain solid, dotted, and dashed strokes in preview, export, and traces', () => {
  const drawing = scene('Segment((-2,-1),(2,-1))\nCircle((0,0),1)\nAngle((-1,0),(0,0),(1,1))')
  const styles = ['dotted', 'dashed', 'solid']
  drawing.objects = drawing.objects.map((object, index) => ({ ...object,
    attributes: { ...defaultAttributes, lineStyle: styles[index], color: '#ff0000', thickness: 7, labelVisible: false },
  }))
  drawing.traces = [drawing.objects.slice(0, 2)]
  const original = structuredClone(drawing)
  for (const appearance of Object.values(appearancePresets)) {
    const options = { ...settings, appearance, strokeScale: 1.5 }
    const preview = asymptoteObjects(drawing.objects, options, view.scale)
    assert.deepEqual(preview.map(object => object.attributes.lineStyle), styles)
    assert.equal(preview[0].attributes.color, appearance.curveColor)
    assert.equal(preview[1].attributes.color, appearance.conicColor)
    const source = asymptoteSource(measureContext(), drawing, options)
    const patterns = [...drawingCommands(source).matchAll(/linetype\(new real\[\] \{([^}]+)\}, scale=false, adjust=false\)/g)]
      .map(match => match[1].split(', ').map(value => Number(value.replace('*px', ''))))
    assert.equal(patterns.length, 4, 'both retained and current dotted/dashed curves keep their patterns')
    for (const index of [0, 2]) {
      assert.equal(patterns[index][0], 0)
      assert.ok(Math.abs(patterns[index][1] - (1 + appearance.thickness * 1.5)) < 1e-5)
      assert.deepEqual(patterns[index + 1], [8, 6])
    }
  }
  assert.deepEqual(drawing, original)
})

test('initial unitsize preserves 10.5pt label proportions at the current zoom', () => {
  for (const scale of [20, 60, 137.927]) {
    const unitSizeCm = initialUnitSize(scale)
    const options = exportLabelOptions({ ...settings, unitSizeCm, fontSizePt: 10.5 }, scale)
    assert.ok(Math.abs(options.fontSize - 14) < 0.001)
    const larger = exportLabelOptions({ ...settings, unitSizeCm: 2 * unitSizeCm, fontSizePt: 10.5 }, scale)
    assert.ok(Math.abs(larger.fontSize - 7) < 0.001, 'larger units make labels smaller relative to geometry')
  }
  const source = exportSource('A=(0,0)', { ...settings, unitSizeCm: 1.5875 })
  assert.match(source, /unitsize\(1.5875cm\);/)
})

test('individual export sizes and automatic placement preserve saved label offsets', () => {
  const objects = createDocument('A=(0,0)\nB=(0.1,0)\nSegment(A,B)').result.graphs.map(graph => ({ ...graph,
    attributes: { ...defaultAttributes, labelPlacements: { '': { offset: { x: -40, y: 25 } } } },
  }))
  const before = structuredClone(objects)
  const options = exportLabelOptions({ ...settings, unitSizeCm: 50 * 2.54 / 96,
    fontSizePt: 21, labelSizes: { '1:': 10.5 } }, 50)
  assert.equal(options.fontSize, 28)
  assert.equal(options.sizes['1:'], 14)
  const layouts = labelLayouts(measureContext(), view, objects, [], options)
  assert.equal(layouts[0].runs[0].font, '14px "Geometry Labels", serif')
  assert.equal(layouts[1].runs[0].font, '28px "Geometry Labels", serif')
  assert.deepEqual(layouts[0].origin, { x: 360, y: 325 })
  const automatic = labelLayouts(measureContext(), view, objects, [], { ...options, automatic: true })
  assert.notDeepEqual(automatic[0].origin, layouts[0].origin)
  assert.deepEqual(objects, before)
})

test('point coordinates use five significant digits without changing document geometry', () => {
  const drawing = scene('A=(0.123456789,-9.87654321)\nB=(2.3456789,0)')
  const original = structuredClone(drawing)
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.match(source, /pair A = \(0.12346, -9.8765\);/)
  assert.match(source, /pair B = \(2.3457, 0\);/)
  assert.deepEqual(drawing, original)
})

test('points combine dots and labels with directional offsets; ordinary paths stay inline', () => {
  const source = exportSource('A=(0.24,0.53)\nB=(3,0)\nC=(0,3)\ns=Segment(A,B)\nc=Circle(A,2)\nr=Region(A,B,C)')
  assert.match(source, /pair A = \(0.24, 0.53\);/)
  assert.match(source, /draw\(A--B, /)
  assert.match(source, /draw\(circle\(A, 2\), /)
  assert.match(source, /draw\(A--B--C--cycle, /)
  assert.match(drawingCommands(source), /dotLabel\("\$A\$", A, [\d.]+\*dir\([-\d.]+\), black1\+linewidth\(8\*px\)\);/)
  assert.ok(source.includes('dotLabel("$A$", A, '))
  assert.doesNotMatch(source, /^path /m)
  assert.doesNotMatch(source, /^label\([^\n]+\{\$[ABC]\$\}/m, 'point labels are part of dot(), not separate calls')
  assert.doesNotMatch(source, /mask|outlines|controls|new path\[\]|import graph;/)
})

test('hidden definitions, aliases, keyword names, and generated color names do not collide', () => {
  const drawing = scene("A=(0,0)\nB=(2,1)\ns=Segment(A,B)\nA'=A\nA_prime=(3,1)\ndraw=(0,3)\nred1=(2,2)\n(1,1)\nP7=(2,2)")
  drawing.points = drawing.objects.filter(object => object.name && object.equation.kind === 'point').map(object => ({ name: object.name, point: object.equation.point }))
  drawing.points.push(...['controls', 'tension', 'atleast', 'curl', 'default', 'Label', 'real', 'px', 'graph', 'colors', 'outlinedLabel', 'Fill', 'NoFill', 'dotfilltype'].map(name => ({ name, point: { x: 1, y: 1 } })))
  drawing.objects = drawing.objects.filter(object => object.name !== 'B')
  drawing.objects[0].attributes = { ...defaultAttributes, color: '#c74440' }
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.match(source, /pair B = \(2, 1\);/)
  assert.doesNotMatch(source, /^dot\([^\n]*, B,/m)
  assert.match(source, /draw\(A--B, /)
  assert.match(source, /pair A_prime = \(0, 0\);/)
  assert.match(source, /pair A_prime_2 = \(3, 1\);/)
  assert.match(source, /pair draw_2 = \(0, 3\);/)
  assert.match(source, /pen red1_2 = rgb\(/)
  for (const keyword of ['controls', 'tension', 'atleast', 'curl', 'default', 'Label', 'real', 'px', 'graph', 'colors', 'Fill', 'NoFill', 'dotfilltype']) {
    assert.ok(source.includes(`pair ${keyword}_2 =`))
  }
  const identifiers = [...source.matchAll(/^(?:pair|pen|path) (\w+)(?: =|\()/gm)].map(match => match[1])
  assert.equal(new Set(identifiers).size, identifiers.length)
})

test('every drawing color is declared once at the start with meaningful family names', () => {
  const drawing = scene('A=(0,0)\nB=(2,1)\nC=(3,2)\ns=Segment(A,B)')
  drawing.objects[0].attributes = { ...defaultAttributes, color: '#c74440' }
  drawing.objects[1].attributes = { ...defaultAttributes, color: '#d01010' }
  drawing.objects[2].attributes = { ...defaultAttributes, color: '#3565b0' }
  drawing.objects[3].attributes = { ...defaultAttributes, color: '#c74440' }
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.match(source, /^pen red1 = rgb\(/m)
  assert.match(source, /^pen red2 = rgb\(/m)
  assert.match(source, /^pen blue1 = rgb\(/m)
  assert.equal((source.match(/^pen red1 =/gm) ?? []).length, 1)
  assert.ok(source.lastIndexOf(' = rgb(') < source.indexOf('// Points'))
  assert.doesNotMatch(source.slice(source.indexOf('// Drawing')), /rgb\(/)
})

test('only angle markers get path variables; hyperbolas keep short analytic functions', () => {
  const source = exportSource('A=(0,0)\nB=(3,0)\nC=(1,3)\na=Angle(B,A,C)\nh=Graph("x^2-y^2=4")\ne=Graph("4x^2+2xy+y^2=12")\np=Graph("y=x^2/3")\nd=Graph("x^2-y^2=0")\nsingle=Graph("x^2+y^2=0")')
  assert.match(source, /^path a = arc\(/m)
  assert.deepEqual([...source.matchAll(/^path (\w+) =/gm)].map(match => match[1]), ['a'])
  assert.equal((source.match(/pair h_branch\d\(real t\)/g) ?? []).length, 2)
  assert.match(source, /draw\(graph\(h_branch1,/)
  assert.match(source, /ellipse\(/)
  assert.match(source, /controls /)
  assert.match(source, /draw\(circle\(A, 0.02\),/)
  assert.match(source, /^import graph;$/m)
})

test('compact point labels retain native TeX scripts, primes, and individual font sizes', () => {
  assert.equal(texLabel("A_{52}^2''"), '${A_{52}^{2}}^{\\prime\\prime}$')
  assert.equal(asyString(texLabel("A'")), '"$A^{\\prime}$"')
  assert.equal(texLabel('50% & $ \\'), '$50\\%\\ \\&\\ \\$\\ \\backslash{}$')
  assert.equal(texLabel('α = 90°'), '$\\alpha{}\\ =\\ 90{}^{\\circ}$')
  const drawing = scene('A=(0,0)\nB=(2,1)')
  drawing.objects[0].attributes = { ...defaultAttributes, label: "A_{52}^2'" }
  const source = asymptoteSource(measureContext(), drawing, { ...settings, labelSizes: { '1:': 18 } })
  assert.match(drawingCommands(source), /^dotLabel\([^\n]+, A, [^\n]+\+fontsize\(18\)\);/m)
  assert.match(source, /^dotLabel\("\$B\$", B, [^\n]+\);/m)
  assert.match(source, /defaultpen\([^\n]+fontsize\(12\)\)/)
})

test('exports preserve bare and delimited LaTeX while escaping surrounding text and invalid formulas', () => {
  assert.equal(texLabel(String.raw`\omega`), String.raw`$\omega$`)
  assert.equal(texLabel(String.raw`rate #2: \(\dfrac{\alpha_1}{2}\) & $$x^2$$`),
    String.raw`rate \#2: $\dfrac{\alpha_1}{2}$ \& $x^2$`)
  assert.equal(texLabel(String.raw`\[\sqrt{2}\]`), String.raw`$\sqrt{2}$`)
  assert.equal(texLabel(String.raw`$\badcommand$`), String.raw`$\$\backslash{}badcommand\$$`)
  assert.equal(texLabel(String.raw`\omega % comment`), String.raw`$\omega $`)
})

function latexLabelSource(symbolic) {
  const drawing = scene('A=(0,0)\nB=(2,0)\nC=(2,1)\ns=Segment(B,C)\na=Angle(B,A,C)', symbolic)
  const labels = { A: String.raw`\omega`, s: String.raw`rate #2: $\dfrac{\alpha_1}{2}$`, a: String.raw`$\theta$` }
  for (const object of drawing.objects) object.attributes = { ...defaultAttributes, label: labels[object.name], labelVisible: !!labels[object.name] }
  const axes = { ...defaultAsymptoteAxes(), visible: true, labelX: String.raw`\(\mathbb{R}\)`, labelY: String.raw`\text{c\"{o}de}` }
  return asymptoteSource(measureContext(), drawing, { ...settings, symbolic, axes,
    clipBounds: { left: -3, right: 4, bottom: -3, top: 4 } })
}

test('evaluated and symbolic source use native math for dots, paths, angles, and axes', () => {
  for (const symbolic of [false, true]) {
    const source = latexLabelSource(symbolic)
    assert.ok(source.includes(String.raw`dotLabel("$\omega$", A,`))
    assert.ok(source.includes(String.raw`outlinedLabel("rate \#2: $\dfrac{\alpha_1}{2}$",`))
    assert.ok(source.includes(String.raw`outlinedLabel("$\theta$ $= `))
    assert.ok(source.includes(String.raw`label("$\mathbb{R}$",`))
    assert.doesNotMatch(source, /\\backslash/)
  }
})

test('contour labels default on and can be disabled in both export and preview', () => {
  const drawing = scene('A=(0,0)')
  const outlined = asymptoteSource(measureContext(), drawing, settings)
  assert.ok(outlined.includes('usepackage("contour");'))
  assert.ok(outlined.includes('dotLabel("$A$", A, '))
  const plain = asymptoteSource(measureContext(), drawing, { ...settings, labelOutline: false })
  assert.doesNotMatch(plain, /contour/)
  assert.ok(plain.includes('dot("$A$", A, '))
  drawing.objects[0].attributes = { ...defaultAttributes, labelVisible: false }
  assert.doesNotMatch(asymptoteSource(measureContext(), drawing, settings), /contour/)
  delete drawing.objects[0].attributes
  const ctx = measureContext(), calls = []
  ctx.strokeText = () => calls.push('outline'); ctx.fillText = () => calls.push('text')
  drawLabels(ctx, view, drawing.objects, [], exportLabelOptions({ ...settings, labelOutline: false }, view.scale))
  assert.deepEqual(calls, ['text'])
  calls.length = 0
  drawLabels(ctx, view, drawing.objects, [], exportLabelOptions(settings, view.scale))
  assert.deepEqual(calls, ['outline', 'text'])
})

test('exported white contours follow font size independently of unitsize and reference view scale', () => {
  for (const unitSizeCm of [0.2, 3, 20]) for (const scale of [30, 120]) {
    const drawing = scene('A=(0,0)\nB=(2,0)')
    drawing.view = { ...view, scale }
    const source = asymptoteSource(measureContext(), drawing, { ...settings, unitSizeCm,
      fontSizePt: 8, labelSizes: { '2:': 16 } })
    assert.ok(source.includes('\\contourlength{0.10714em}'))
    assert.doesNotMatch(source, /contourlength\{[^}]*bp\}/)
    assert.match(drawingCommands(source), /^dotLabel\([^\n]+, B, [^\n]+\+fontsize\(16\)\);/m)
  }
})

test('filldraw combines adjacent fill/stroke operations while preserving intervening layers', () => {
  const single = scene('A=(0,0)\nc=Circle(A,2)')
  single.objects[1].attributes = { ...defaultAttributes, fillColor: '#ff0000', opacity: 0.3 }
  assert.match(asymptoteSource(measureContext(), single, settings), /filldraw\(circle\(A, 2\), red1\+opacity\(0.3\),/)
  const drawing = scene('A=(0,0)\nB=(3,0)\nC=(0,3)\nr=Region(A,B,C)\nc=Circle(A,2)')
  drawing.objects[3].attributes = { ...defaultAttributes, fillColor: '#ff0000', opacity: 0.3 }
  drawing.objects[4].attributes = { ...defaultAttributes, fillColor: '#0000ff' }
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.match(source, /filldraw\(A--B--C--cycle, red1\+opacity\(0.3\)\+evenodd,/)
  assert.ok(source.indexOf('fill(circle(A, 2)') < source.indexOf('filldraw(A--B--C--cycle'))
  assert.ok(source.indexOf('filldraw(A--B--C--cycle') < source.indexOf('draw(circle(A, 2)'))
  assert.doesNotMatch(source, /filldraw\(circle/)
})

test('deferred patterns disappear in preview and export without changing saved appearance', () => {
  const drawing = scene('A=(0,0)\nc=Circle(A,2)')
  drawing.objects[1].attributes = { ...defaultAttributes, fillColor: '#0000ff', fillStyle: 'crosshatched' }
  const before = structuredClone(drawing)
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.doesNotMatch(source, /^fill(?:draw)?\(/m)
  assert.match(source, /draw\(circle\(A, 2\),/)
  assert.equal(exportObjects(drawing.objects)[1].attributes.fillColor, 'none')
  assert.deepEqual(drawing, before)
})

test('hide shading removes all fills, including traces, without mutating saved appearance', () => {
  const drawing = scene('A=(0,0)\nB=(3,0)\nC=(0,3)\nr=Region(A,B,C)\nc=Circle(A,2)\na=Angle(B,A,C)')
  drawing.objects[3].attributes = { ...defaultAttributes, fillColor: '#ff0000' }
  drawing.objects[4].attributes = { ...defaultAttributes, fillColor: '#0000ff' }
  drawing.traces = [[drawing.objects[3], drawing.objects[4], drawing.objects[5]]]
  const original = structuredClone(drawing)
  assert.match(asymptoteSource(measureContext(), drawing, settings), /^fill(?:draw)?\(/m)
  const source = asymptoteSource(measureContext(), drawing, { ...settings, hideShading: true })
  assert.doesNotMatch(source, /^fill(?:draw)?\(/m)
  const preview = exportObjects(drawing.objects, true)
  for (const index of [3, 4, 5]) assert.equal(preview[index].attributes.fillColor, 'none')
  assert.deepEqual(drawing, original)
})

test('tight drawing bounds and point-label offsets do not depend on canvas margins', () => {
  const drawing = scene('A=(-3,-2)\nB=(3,-2)\nC=(0,3)\nr=Region(A,B,C)')
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.doesNotMatch(source, /viewFrame|\bbox\(|\bclip\(/)
  assert.equal(asymptoteSource(measureContext(), { ...drawing, view: { ...view, center: { x: 1, y: -1 } } }, settings), source)
})

test('export axes precede traced dots and current geometry', () => {
  const drawing = scene('A=(0,0)\nc=Circle(A,2)')
  drawing.traces = [[{ equation: { kind: 'point', point: { x: -2, y: 1 } } }]]
  const source = asymptoteSource(measureContext(), drawing, { ...settings, axes: { ...defaultAsymptoteAxes(), visible: true } })
  assert.match(source, /Coordinate axes/)
  assert.doesNotMatch(source, /\\\$/)
  assert.match(source, /Arrow\(size=5\)/)
  assert.match(source, /dot\(\(-2, 1\), /)
  assert.ok(source.indexOf('dot((-2, 1),') < source.indexOf('draw(circle(A, 2)'))
})

test('graph imports follow emitted paths, including traced hyperbolas', () => {
  const drawing = scene('e=Graph("4x^2+2xy+y^2=12")\np=Graph("y=x^2/3")\nh=Graph("x^2-y^2=4")')
  const hyperbola = drawing.objects.pop()
  assert.doesNotMatch(asymptoteSource(measureContext(), drawing, settings), /import graph;/)
  drawing.objects.push({ ...hyperbola, attributes: { ...defaultAttributes, hidden: true } })
  assert.doesNotMatch(asymptoteSource(measureContext(), drawing, settings), /import graph;/)
  drawing.traces = [[hyperbola]]
  assert.match(asymptoteSource(measureContext(), drawing, settings), /^import graph;$/m)
})

function richSource(options = {}) {
  const drawing = scene("A=(-3,-2)\nB=(3,-2)\nC=(0,3)\nc=Circle(A,4)\ne=Graph(\"4x^2+2xy+y^2=12\")\nh=Graph(\"x^2-y^2=4\")\np=Graph(\"y=x^2/3\")\na=Angle(B,A,C)\nr=Region(A,B,C)\nu=Arc(A,B,C)\nA'=A\nA_prime=(1,2)\ndraw=(2,3)\nred1=(2,2)")
  drawing.objects = drawing.objects.map((object, i) => ({ ...object, attributes: { ...defaultAttributes,
    label: object.name ? `${object.name}_{52}^2'` : undefined, color: i % 2 ? '#c74440' : '#3565b0',
    fillColor: 'boundary', opacity: 0.25, lineStyle: ['solid', 'dashed', 'dotted'][i % 3],
  } }))
  drawing.points = ['controls', 'tension', 'atleast', 'curl', 'default', 'Label', 'real', 'graph', 'colors', 'outlinedLabel', 't', 'Fill', 'NoFill', 'dotfilltype'].map(name => ({ name, point: { x: 0, y: 0 } }))
  return asymptoteSource(measureContext(), drawing, { ...settings, axes: { ...defaultAsymptoteAxes(), visible: true, grid: true }, automatic: true, ...options })
}
const hasAsymptote = spawnSync('asy', ['--version'], { encoding: 'utf8' }).status === 0
test('real Asymptote compiles compact labeled dots, dir offsets, inline shapes, fills, and collision-safe names', { skip: !hasAsymptote }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-readable-asy-'))
  try {
    for (const [name, source] of [['native', exportSource('A=(0,0)\nB=(3,0)\nC=(0,3)\nc=Circle(A,2)\na=Angle(B,A,C)\nu=Arc(A,B,C)')],
      ['cp-infinity',exportSource('P=CP(1,0,0)\nQ=CP(1,2)\nN=CP(1,i)')],
      ['parametric', richSource()], ['no-contour', richSource({ labelOutline: false })], ['unshaded', richSource({ hideShading: true })],
      ['axes-dashed', richSource({ axes: { ...defaultAsymptoteAxes(), visible: true, grid: true, style: 'dashed', labelX: '$\\frac{x}{2}$', labelY: '\\theta' }, clipBounds: { left: -5, right: 5, bottom: -5, top: 5 } })]]) {
      writeFileSync(join(directory, `${name}.asy`), source)
      const result = spawnSync('asy', ['-f', 'pdf', '-noV', `${name}.asy`], { cwd: directory, encoding: 'utf8', timeout: 30000 })
      assert.equal(result.status, 0, result.stderr)
      assert.ok(readFileSync(join(directory, `${name}.pdf`)).length > 1000)
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('rendered PDF bounds tightly enclose an offset diagram independently of canvas margins', { skip: !hasAsymptote }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-bounds-'))
  try {
    const drawing = scene('A=(2,-1)\nB=(4,-1)\nC=(2,1)\ns=Segment(A,B)\nr=Region(A,B,C)')
    const boxes = []
    for (const [index, x] of [0, 1].entries()) {
      writeFileSync(join(directory, `diagram${index}.asy`), asymptoteSource(measureContext(), { ...drawing, view: { ...view, center: { x, y: 0 } } }, settings))
      const result = spawnSync('asy', ['-f', 'pdf', '-noV', `diagram${index}.asy`], { cwd: directory, encoding: 'utf8', timeout: 30000 })
      assert.equal(result.status, 0, result.stderr)
      const match = /\/MediaBox\s*\[([^\]]+)\]/.exec(readFileSync(join(directory, `diagram${index}.pdf`), 'latin1'))
      assert.ok(match)
      boxes.push(match[1].trim().split(/\s+/).map(Number))
    }
    assert.deepEqual(boxes[0], boxes[1])
    const [left, bottom, right, top] = boxes[0]
    assert.ok(right - left < 120 && top - bottom < 120)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

const hasGhostscript = spawnSync('gs', ['--version'], { encoding: 'utf8' }).status === 0
test('AoPS exports compile native Greek labels with white outlines', { skip: !hasAsymptote || !hasGhostscript }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-aops-'))
  try {
    for (const symbolic of [false, true]) {
      const drawing = scene('A=(0,0)\nB=(2,1)\ns=Segment(A,B)', symbolic)
      drawing.objects[0].attributes = { ...defaultAttributes, label: String.raw`\omega` }
      drawing.objects[2].attributes = { ...defaultAttributes, label: String.raw`$\frac{\alpha}{2}$` }
      const source = asymptoteSource(measureContext(), drawing, { ...settings, symbolic, aopsCompatible: true })
      assert.doesNotMatch(source, /amsmath|amssymb|xcolor|unicode-math/)
      assert.match(source, /usepackage\("contour"\)/)
      assert.ok(source.includes(String.raw`dotLabel("$\omega$", A,`))
      writeFileSync(join(directory, 'aops.asy'), source)
      const compiled = spawnSync('asy', ['-f', 'pdf', '-noV', 'aops.asy'], { cwd: directory, encoding: 'utf8', timeout: 30000 })
      assert.equal(compiled.status, 0, `${compiled.stdout}\n${compiled.stderr}`)
      const extracted = spawnSync('gs', ['-q', '-dBATCH', '-dNOPAUSE', '-sDEVICE=txtwrite', '-o', '-', 'aops.pdf'],
        { cwd: directory, encoding: 'utf8', timeout: 30000 })
      assert.equal(extracted.status, 0, extracted.stderr)
      assert.match(extracted.stdout, /ω/)
      assert.match(extracted.stdout, /α/)
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('native Asymptote renders the omega glyph in both source modes', { skip: !hasAsymptote || !hasGhostscript }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-latex-label-'))
  try {
    for (const symbolic of [false, true]) {
      const name = symbolic ? 'symbolic' : 'evaluated'
      writeFileSync(join(directory, `${name}.asy`), latexLabelSource(symbolic))
      const compiled = spawnSync('asy', ['-f', 'pdf', '-noV', `${name}.asy`], { cwd: directory, encoding: 'utf8', timeout: 30000 })
      assert.equal(compiled.status, 0, compiled.stderr)
      const extracted = spawnSync('gs', ['-q', '-dBATCH', '-dNOPAUSE', '-sDEVICE=txtwrite', '-o', '-', `${name}.pdf`],
        { cwd: directory, encoding: 'utf8', timeout: 30000 })
      assert.equal(extracted.status, 0, extracted.stderr)
      assert.match(extracted.stdout, /ω/)
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

const hasUnicodeMath = spawnSync('xelatex', ['--version']).status === 0 &&
  spawnSync('kpsewhich', ['unicode-math.sty']).status === 0
test('native LaTeX labels compile with an enclosing unicode-math preamble', { skip: !hasAsymptote || !hasUnicodeMath }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-unicode-math-'))
  try {
    const preamble = String.raw`texpreamble("\usepackage{unicode-math}");`
    writeFileSync(join(directory, 'unicode-math.asy'), `${preamble}\n${latexLabelSource(false)}`)
    const compiled = spawnSync('asy', ['-f', 'pdf', '-tex', 'xelatex', '-noV', 'unicode-math.asy'],
      { cwd: directory, encoding: 'utf8', timeout: 30000 })
    assert.equal(compiled.status, 0, `${compiled.stdout}\n${compiled.stderr}`)
    assert.ok(readFileSync(join(directory, 'unicode-math.pdf')).length > 1000)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('native outlined labels retain their color instead of turning black inside contour groups', { skip: !hasAsymptote || !hasGhostscript }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-label-color-'))
  try {
    const drawing = scene('A=(0,0)')
    drawing.objects[0].attributes = { ...defaultAttributes, color: '#c74440' }
    writeFileSync(join(directory, 'label-color.asy'), asymptoteSource(measureContext(), drawing, settings))
    const compiled = spawnSync('asy', ['-f', 'pdf', '-noV', 'label-color.asy'], { cwd: directory, encoding: 'utf8', timeout: 30000 })
    assert.equal(compiled.status, 0, compiled.stderr)
    const raster = spawnSync('gs', ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=ppmraw', '-r144',
      '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', '-sOutputFile=label-color.ppm', 'label-color.pdf'],
    { cwd: directory, encoding: 'utf8', timeout: 30000 })
    assert.equal(raster.status, 0, raster.stderr)
    const ppm = readFileSync(join(directory, 'label-color.ppm'))
    const header = /^P6\s+(?:#[^\n]*\n\s*)*(\d+)\s+(\d+)\s+255\s/.exec(ppm.subarray(0, 256).toString('ascii'))
    assert.ok(header)
    let red = 0, black = 0
    for (let i = header[0].length; i < ppm.length; i += 3) {
      const [r, g, b] = ppm.subarray(i, i + 3)
      if (r > g + 50 && r > b + 50) red++
      if (Math.max(r, g, b) < 80) black++
    }
    assert.ok(red > 20, 'the diagram contains its red dot and label')
    assert.equal(black, 0, 'contour must not reset the label to black')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('native clipping limits infinite lines, fills, dots, and labels to the chosen world rectangle', { skip: !hasAsymptote }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-crop-'))
  try {
    const drawing = scene('A=(-3,0)\nB=(3,0)\ng=Line(A,B)\nC=(0,-3)\nD=(0,3)\nh=Line(C,D)\nc=Circle((0,0),2)')
    drawing.objects.at(-1).attributes = { ...defaultAttributes, fillColor: '#0000ff', opacity: 0.2 }
    const source = asymptoteSource(measureContext(), drawing, { ...settings,
      clipBounds: { left: -1, right: 2, bottom: -1, top: 1 },
    })
    assert.match(source, /clip\(currentpicture, box\(\(-1, -1\), \(2, 1\)\)\);\n$/)
    assert.ok(source.indexOf('clip(currentpicture') > source.lastIndexOf('label('))
    assert.doesNotMatch(source, /path (?!angle)/)
    writeFileSync(join(directory, 'crop.asy'), source)
    const compiled = spawnSync('asy', ['-f', 'pdf', '-noV', 'crop.asy'], { cwd: directory, encoding: 'utf8', timeout: 30000 })
    assert.equal(compiled.status, 0, compiled.stderr)
    const box = /\/MediaBox\s*\[([^\]]+)\]/.exec(readFileSync(join(directory, 'crop.pdf'), 'latin1'))
    assert.ok(box)
    const [left, bottom, right, top] = box[1].trim().split(/\s+/).map(Number)
    const unit = settings.unitSizeCm * 72 / 2.54
    assert.ok(Math.abs(right - left - 3 * unit) < 1, 'page width follows the crop, not the original viewport or off-box dots')
    assert.ok(Math.abs(top - bottom - 2 * unit) < 1, 'page height follows the crop, including clipped fills')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('hollow points use compact native dots with white fill and physical border widths', () => {
  for (const scale of [20, 60, 150]) {
    const drawing = scene('A=(0,0)')
    drawing.view = { ...view, scale }
    drawing.objects[0].attributes = { ...defaultAttributes, pointStyle: 'ring', size: 20 }
    const source = asymptoteSource(measureContext(), drawing, settings)
    assert.match(drawingCommands(source), /^dotLabel\("\$A\$", A, [^\n]+black1\+linewidth\(4.4\*px\)\);/m)
    assert.match(source, /dotfactor=1\/0.22;/)
    assert.match(source, /^dotfilltype=Fill\(white1\);$/m)
    assert.match(source, /^pen white1 = rgb\(1, 1, 1\);/m)
    assert.doesNotMatch(source, /circle\(A|^label\(/m)
  }
})

test('adaptive trace markers use their retained sample geometry, independently of the current drawing', () => {
  const drawing = scene('g=Line((-3,0),(3,0))')
  const adaptive = (x, y) => ({ equation: { kind: 'point', point: { x, y } },
    attributes: { ...defaultAttributes, pointStyle: 'adaptive' } })
  drawing.traces = [[adaptive(-2, 0)], [adaptive(2, 1), ...scene('s=Segment((1,1),(3,1))').objects]]
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.match(source, /dot\(\(-2, 0\),/, 'an isolated retained point stays visible even when a current line passes through it')
  assert.doesNotMatch(source, /dot\(\(2, 1\),/, 'a retained point blends into its own retained segment')
})

function nativePixels(directory, name, source) {
  writeFileSync(join(directory, `${name}.asy`), source)
  const compiled = spawnSync('asy', ['-f', 'pdf', '-noV', `${name}.asy`], { cwd: directory, encoding: 'utf8', timeout: 30000 })
  assert.equal(compiled.status, 0, compiled.stderr)
  const raster = spawnSync('gs', ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=ppmraw', '-r144',
    '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', `-sOutputFile=${name}.ppm`, `${name}.pdf`],
  { cwd: directory, encoding: 'utf8', timeout: 30000 })
  assert.equal(raster.status, 0, raster.stderr)
  const ppm = readFileSync(join(directory, `${name}.ppm`))
  const header = /^P6\s+(?:#[^\n]*\n\s*)*(\d+)\s+(\d+)\s+255\s/.exec(ppm.subarray(0, 256).toString('ascii'))
  assert.ok(header)
  const width = Number(header[1]), height = Number(header[2]), offset = header[0].length
  return { width, height, data: ppm.subarray(offset), at(x, y) {
    const index = offset + 3 * (Math.floor(y) * width + Math.floor(x))
    return [...ppm.subarray(index, index + 3)]
  } }
}

test('symbolic edits propagate through curve parameters, aliases, and derived points after restrictions are removed', { skip: !hasAsymptote }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-symbolic-edit-'))
  try {
    const source = exportSource('A=(-2,0)\nB=(2,0)\ns=Segment(A,B)\nP=Point(s)\nQ=P\nM=Midpoint(Q,B)\nRestrict(P,P.x==1)',
      { ...settings, symbolic: true, clipBounds: { left: -5, right: 4, bottom: -3, top: 3 } })
    assert.match(source, /^pair A = \(-2, 0\);$/m)
    const parameter = /^real P_t = ([^;]+);$/m
    assert.ok(Math.abs(Number(source.match(parameter)?.[1]) - 0.75) < 1e-10)
    assert.doesNotMatch(source, /Restrict\(/)
    const edited = source.replace('pair A = (-2, 0);', 'pair A = (-4, 2);').replace(parameter, 'real P_t = 0.25;')
    writeFileSync(join(directory, 'edited.asy'), edited + '\nwrite(P);\nwrite(Q);\nwrite(M);\n')
    const result = spawnSync('asy', ['-f', 'pdf', '-noV', 'edited.asy'], { cwd: directory, encoding: 'utf8', timeout: 30000 })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.stdout.trim().split('\n'), ['(-2.5,1.5)', '(-2.5,1.5)', '(-0.25,0.75)'])
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('symbolic intersections keep distinct branches when the construction translates', { skip: !hasAsymptote }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-symbolic-branches-'))
  try {
    const source = exportSource(`A=(0,0)
B=(2,0)
g=Line(A,B)
c=Circle(A,B)
P=Intersect(g,c,1)
Q=Intersect(g,c,2)`, { ...settings, symbolic: true })
    const edited = source.replace('pair A = (0, 0);', 'pair A = (10, 5);').replace('pair B = (2, 0);', 'pair B = (12, 5);')
    writeFileSync(join(directory, 'branches.asy'), edited + '\nwrite(P);\nwrite(Q);\n')
    const result = spawnSync('asy', ['-f', 'pdf', '-noV', 'branches.asy'], { cwd: directory, encoding: 'utf8', timeout: 30000 })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.stdout.trim().split('\n').sort(), ['(12,5)', '(8,5)'])
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('symbolic paths preserve the standard render and expand into an edited clipping box', { skip: !hasAsymptote || !hasGhostscript }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-symbolic-render-'))
  try {
    const drawing = scene(`A=(-3,-2)
B=(3,-2)
C=(1,3)
I=Incenter(A,B,C)
D=Foot(I,Line(A,B))
c=Circle(I,D)
s=Segment(A,B)
g=Line(A,C)
a=Angle(A,B,C)
u=Arc(A,C,B)
r=Region(A,B,C)
e=Graph("x^2+2y^2=2")
k=Graph("y=x^2/2-2")
h=Graph("x^2-y^2=6")`, true)
    drawing.objects = drawing.objects.map(object => ({ ...object, attributes: {
      ...defaultAttributes, lineStyle: object.name === 'g' ? 'dashed' : 'solid', pointStyle: 'ring',
      fillColor: ['r', 'c', 'a', 'h', 'k'].includes(object.name) ? '#efc8ac' : 'none', opacity: 0.35,
      markerStyle: object.name === 's' ? 'crosses' : object.name === 'a' ? 'arcs' : 'none', markerCount: 2,
    } }))
    drawing.view = { ...view, width: 500, height: 400 }
    const options = { ...settings, axes: { ...defaultAsymptoteAxes(), visible: true, grid: true },
      clipBounds: { left: -5, right: 5, bottom: -4, top: 4 } }
    const normal = nativePixels(directory, 'standard', asymptoteSource(measureContext(), drawing, options))
    const source = asymptoteSource(measureContext(), drawing, { ...options, symbolic: true })
    const symbolic = nativePixels(directory, 'symbolic', source)
    assert.equal(symbolic.width, normal.width)
    assert.equal(symbolic.height, normal.height)
    let changed = 0
    for (let i = 0; i < normal.data.length; i += 3) {
      if ([0, 1, 2].some(channel => Math.abs(normal.data[i + channel] - symbolic.data[i + channel]) > 16)) changed++
    }
    assert.ok(changed / (normal.width * normal.height) < 0.005, `${changed} significantly different pixels`)
    const cropped = nativePixels(directory, 'expanded', source.replace('pair clipMax = (5, 4);', 'pair clipMax = (6, 5);'))
    assert.ok(cropped.width > symbolic.width + 60)
    assert.ok(cropped.height > symbolic.height + 60)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('native renders retain hollow centers, marker sizes, blended points, and underlying shading at different scales', { skip: !hasAsymptote || !hasGhostscript }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-point-appearance-'))
  try {
    for (const [index, [scale, unitSizeCm, hollow]] of [[20, 0.5, false], [150, 2.5, false], [60, 1.5875, true]].entries()) {
      const drawing = scene('R=(-1.5,0)\nS=(-0.5,0)\nT=(0.5,0)\nU=(1.5,0)\ns=Segment((-2,0),(-1,0))\nt=Segment((0.1,0),(0.9,0))\nr=Region((-3,-1),(3,-1),(3,1),(-3,1))')
      drawing.view = { ...view, scale }
      drawing.objects = drawing.objects.map((object, i) => ({ ...object, regionOutline: false,
        attributes: { ...defaultAttributes, labelVisible: false, color: i < 4 ? '#c74440' : '#3565b0',
          size: 20, pointStyle: ['ring', hollow ? 'ring' : 'dot', 'adaptive', 'adaptive'][i],
          thickness: 5, fillColor: i === 6 ? '#66aaff' : 'none', opacity: 0.4 },
      }))
      const clipBounds = { left: -3, right: 3, bottom: -1, top: 1 }
      const pixels = nativePixels(directory, `markers-${index}`, asymptoteSource(measureContext(), drawing, { ...settings, unitSizeCm, clipBounds }))
      const factor = unitSizeCm * 72 / 2.54 * 2
      const at = (x, y) => pixels.at((x + 3) * factor, (1 - y) * factor)
      assert.ok(at(-1.5, 0).every(channel => channel > 245), 'hollow centers stay opaque white over curves and fills')
      const edge = at(-1.5, 7.8 * 1.5 / factor)
      assert.ok(edge[0] > 170 && edge[1] < 110 && edge[2] < 110, `the ring border has its point color at its physical radius: ${edge}`)
      const outside = at(-1.5, 14 * 1.5 / factor)
      assert.ok(outside[0] < 220 && outside[1] < 240 && outside[2] > 245, `shading outside the marker remains visible: ${outside}`)
      for (const x of [-0.5, 1.5]) {
        const dot = at(x, 0)
        if (hollow && x === -0.5) assert.ok(dot.every(channel => channel > 245), 'default hollow fill keeps its center white')
        else assert.ok(dot[0] > 170 && dot[1] < 110 && dot[2] < 110, 'solid and isolated adaptive dots keep their color')
      }
      const blended = at(0.5, 0)
      assert.ok(blended[0] < 90 && blended[1] < 140 && blended[2] > 140, `adaptive markers show the incident curve: ${blended}`)
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('plain exports use string labels and short directional alignments in one dot per point style', () => {
  const drawing = scene('A=(0,0)\nB=(2,0)\nC=(4,0)\ns=Segment((3,0),(5,0))')
  drawing.objects = drawing.objects.map((object, index) => ({ ...object,
    attributes: { ...defaultAttributes, labelVisible: index < 3, pointStyle: ['dot', 'ring', 'adaptive'][index] },
  }))
  const source = asymptoteSource(measureContext(), drawing, { ...settings, labelOutline: false })
  assert.match(drawingCommands(source), /^dot\("\$A\$", A, [\d.]+\*dir\([-\d.]+\), black1\+linewidth\(8\*px\)\);$/m)
  assert.match(drawingCommands(source), /^dot\("\$B\$", B, [^\n]+filltype=Fill\(white1\)\);$/m)
  assert.match(drawingCommands(source), /^dot\("\$C\$", C, [^\n]+linewidth\(0\*px\), filltype=NoFill\);$/m)
  assert.doesNotMatch(source, /\bLabel\(|\bshift\(|^label\(|filldraw\(circle/m)
  assert.equal((source.match(/^dot\(/gm) ?? []).length, 3)
})

test('centered and overlapping point-label placements produce finite compact alignments', () => {
  const drawing = scene('A=(0,0)\nB=(2,0)')
  const options = exportLabelOptions(settings, view.scale)
  const first = labelLayouts(measureContext(), view, drawing.objects, [], options)[0]
  const center = { x: (first.bounds.left + first.bounds.right) / 2, y: (first.bounds.top + first.bounds.bottom) / 2 }
  drawing.objects[0].attributes = { ...defaultAttributes, labelPlacements: { '': { offset: {
    x: (first.origin.x - center.x) * 14 / first.fontSize, y: (first.origin.y - center.y) * 14 / first.fontSize,
  } } } }
  drawing.objects[1].attributes = { ...defaultAttributes, labelPlacements: { '': { offset: { x: 1, y: 1 } } } }
  const source = asymptoteSource(measureContext(), drawing, { ...settings, labelOutline: false })
  assert.match(drawingCommands(source), /^dot\("\$A\$", A, \(0,0\), /m)
  assert.doesNotMatch(source, /NaN|Infinity|\bLabel\(|\bshift\(/)
})

test('native compact dot labels stay near dragged preview positions in every direction', { skip: !hasAsymptote || !hasGhostscript }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'geometry-asy-compact-alignment-'))
  try {
    const drawing = scene('A=(-3,2)\nB=(0,2)\nC=(3,2)\nD=(-3,-1)\nE=(0,-1)\nF=(3,-1)\nG=(0,-3)\nr=Region((-5,-4),(5,-4),(5,4),(-5,4))')
    const offsets = [[32,-24],[-45,-18],[-30,32],[30,24],[4,-36],[4,40],[-50,-2]]
    drawing.objects = drawing.objects.map((object, index) => ({ ...object, regionOutline: false,
      attributes: index < offsets.length ? { ...defaultAttributes, color: '#c74440',
        labelPlacements: { '': { offset: { x: offsets[index][0], y: offsets[index][1] } } } } :
        { ...defaultAttributes, labelVisible: false, fillColor: '#ffffff', opacity: 1 },
    }))
    const clipBounds = { left: -5, right: 5, bottom: -4, top: 4 }
    const layouts = labelLayouts(measureContext(), view, drawing.objects, [], exportLabelOptions(settings, view.scale))
    const pixels = nativePixels(directory, 'labels', asymptoteSource(measureContext(), drawing, { ...settings, clipBounds, labelOutline: false }))
    const factor = settings.unitSizeCm * 72 / 2.54 * 2, cssPixel = factor / view.scale
    for (const layout of layouts) {
      const centerX = (layout.bounds.left + layout.bounds.right) / 2, centerY = (layout.bounds.top + layout.bounds.bottom) / 2
      const x = (clipBounds.right + (centerX - view.width / 2) / view.scale) * factor
      const y = (clipBounds.top + (centerY - view.height / 2) / view.scale) * factor
      const object = drawing.objects.find(object => object.row === layout.row), point = object.equation.point
      const anchorX = (point.x - clipBounds.left) * factor, anchorY = (clipBounds.top - point.y) * factor
      const ink = []
      for (let row = Math.floor(y - 14 * cssPixel); row <= y + 14 * cssPixel; row++) {
        for (let column = Math.floor(x - 14 * cssPixel); column <= x + 14 * cssPixel; column++) {
          if (Math.hypot(column - anchorX, row - anchorY) < 7 * cssPixel) continue
          const [r, g, b] = pixels.at(column, row)
          if (r > 130 && g < 130 && b < 130) ink.push([column, row])
        }
      }
      assert.ok(ink.length > 3, `${layout.text} renders near its saved location`)
      const actualX = (Math.min(...ink.map(p => p[0])) + Math.max(...ink.map(p => p[0]))) / 2
      const actualY = (Math.min(...ink.map(p => p[1])) + Math.max(...ink.map(p => p[1]))) / 2
      assert.ok(Math.hypot(actualX - x, actualY - y) < 6 * cssPixel, `${layout.text} stays within six canvas pixels of its preview center`)
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

test('common hollow fills are declared once while solid exceptions retain their style', () => {
  const drawing = scene('A=(0,0)\nB=(1,0)\nC=(2,0)\nD=(3,0)')
  drawing.objects = drawing.objects.map((object, index) => ({ ...object,
    attributes: { ...defaultAttributes, pointStyle: index < 3 ? 'ring' : 'dot' },
  }))
  const source = asymptoteSource(measureContext(), drawing, { ...settings, labelOutline: false })
  assert.match(source, /^dotfilltype=Fill\(white1\);$/m)
  assert.equal((source.match(/Fill\(white1\)/g) ?? []).length, 1)
  assert.doesNotMatch(source, /^dot\([^\n]+, [ABC], [^\n]+filltype=/m)
  assert.match(drawingCommands(source), /^dot\("\$D\$", D, [^\n]+filltype=Fill\);$/m)
  assert.ok(source.indexOf('pen white1 =') < source.indexOf('dotfilltype='))
})

test('trace samples share the common dot fill without repeated per-dot arguments', () => {
  const drawing = scene('A=(0,0)')
  drawing.traces = [-2, -1].map(x => [{ equation: { kind: 'point', point: { x, y: 1 } },
    attributes: { ...defaultAttributes, pointStyle: 'ring' } }])
  const source = asymptoteSource(measureContext(), drawing, settings)
  assert.equal((source.match(/Fill\(white1\)/g) ?? []).length, 1)
  assert.match(drawingCommands(source), /^dot\(\(-2, 1\), black1\+linewidth\(1.76\*px\)\);$/m)
  assert.match(drawingCommands(source), /^dotLabel\([^\n]+, A, [^\n]+filltype=Fill\);$/m)
})

test('custom axes export within the crop with independent spacing, origins, grid and TeX labels', () => {
  const drawing = scene('A=(3,3)')
  const crop = { left: -2, right: 4, bottom: -3, top: 5 }
  const axes = { ...defaultAsymptoteAxes(), visible: true, origin: { x: 1, y: 2 }, stepX: 2, stepY: 3,
    grid: true, numbers: false, style: 'dashed', labelX: 'u_1', labelY: 'v^2', fontSizePt: 9 }
  const source = asymptoteSource(measureContext(), drawing, { ...settings, axes, clipBounds: crop })
  assert.match(source, /draw\(\(-2, 2\)--\(4, 2\)/)
  assert.match(source, /draw\(\(1, -3\)--\(1, 5\)/)
  assert.match(drawingCommands(source), /draw\(\(3, -3\)--\(3, 5\), .*linewidth\(0.3pt\)/)
  assert.match(source, /linetype\(new real\[\] \{3pt, 2pt\}/)
  assert.match(drawingCommands(source), /label\("\$u_\{1\}\$".*fontsize\(9\)/)
  assert.doesNotMatch(source, /label\("\$[0-9-]+\$"/)
  assert.match(source, /clip\(currentpicture, box\(\(-2, -3\), \(4, 5\)\)\)/)
  const offscreen = asymptoteSource(measureContext(), drawing, { ...settings, axes: { ...axes, grid: false, origin: { x: 100, y: 100 } }, clipBounds: crop })
  assert.doesNotMatch(offscreen, /label\("\$u_\{1\}\$"|label\("\$v\^\{2\}\$"/)
})

test('axes percentage scales coordinates and tick spacing without changing printed pens or type', () => {
  const drawing = scene('A=(0,0)'), axes = { ...defaultAsymptoteAxes(), visible: true, grid: true, scalePercent: 200 }
  const source = asymptoteSource(measureContext(), drawing, { ...settings, axes, clipBounds: { left: -5, right: 5, bottom: -5, top: 5 } })
  assert.match(drawingCommands(source), /draw\(\(2, -5\)--\(2, 5\), .*linewidth\(0.3pt\)/)
  assert.match(source, /label\("\$1\$", \(2, /)
  assert.match(source, /linewidth\(0.6pt\)/)
  assert.match(source, /fontsize\(10\)/)
})

test('outermost line exports and temporary presets retain the extended shaft and both arrowheads', async () => {
 const { pointsOnLine, lineDisplayGeometry } = await import(moduleUrl('src/presentation/line-extent.ts'))
 const doc = createDocument('A=(-2,0)\nB=(2,0)\ng=Line(A,B)')
 const curve = doc.result.variables.get('g')
 const equation = lineDisplayGeometry(curve.equation, { mode: 'outermost' }, pointsOnLine(doc.result, curve.equation))
 const object = { equation, parameterization: curve.parameterization, attributes: { ...defaultAttributes, lineExtent: { mode: 'outermost' } } }
 const drawing = { view, objects: [object] }
 for (const appearance of [undefined, appearancePresets.Sketch]) {
  const source = asymptoteSource(measureContext(), drawing, { ...settings, appearance })
  const lines = source.split('\n').filter(line => line.startsWith('draw('))
  assert.equal(lines.length, 3)
  assert.match(lines[0], /-0\.07\*\(4, 0\)/); assert.match(lines[0], /1\.07\*\(4, 0\)/)
  assert.match(lines[1], /--.*--/); assert.match(lines[2], /--.*--/)
  const larger = asymptoteSource(measureContext(), drawing, { ...settings, appearance, arrowSize: { value: 200, unit: '%' } })
    .split('\n').filter(line => line.startsWith('draw('))
  assert.equal(larger[0], lines[0])
  assert.notEqual(larger[1], lines[1])
  assert.notEqual(larger[2], lines[2])
 }
})

test('symbolic outermost line export uses all proven points and excludes coincidental overlap', async () => {
 const { pointsOnLine, lineDisplayGeometry } = await import(moduleUrl('src/presentation/line-extent.ts'))
 const drawing = scene('A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nP=Foot((4,1),g)\nQ=(6,0)', true)
 const line = drawing.objects.find(object => object.name === 'g')
 const extent = { mode: 'outermost', arrows: false, startExtension: 1, endExtension: 2 }
 line.sourceEquation = line.equation
 line.equation = lineDisplayGeometry(line.equation, extent, pointsOnLine(drawing.program.result, line.equation))
 line.attributes = { ...defaultAttributes, lineExtent: extent }
 const source = asymptoteSource(measureContext(), drawing, { ...settings, symbolic: true })
 assert.match(source, /gExtent = lineExtent\(g, new pair\[\] \{A, B, P\}, 1\.0, 2\.0\);/)
 assert.match(source, /geoLinePath\(gExtent,/)
})

test('symbolic export uses dynamic distances and segment lengths while retaining shorthand lines', () => {
  const source = exportSource(`A=(0,0)
B=(3,4)
d=AB
s=Segment(A,B)
c=Circle(A,s)
P=Point(d)
Q=(d,s)`, { ...settings, symbolic: true })
  assert.match(source, /real d = length\(\(B-A\)\);/)
  assert.match(source, /GeoCurve c = geoCircle\(A, length\(\(s\)\.direction\)\);/)
  assert.match(source, /pair P = geoPointAt\(geoLine\(A, \(B-A\)\), P_t\);/)
  assert.match(source, /pair Q = \(d, length\(\(s\)\.direction\)\);/)
})

test('arrow scaling resizes the directed angle decoration while preserving its arc', () => {
  const construction = 'A=(1,0)\nB=(0,0)\nC=(1,1)\na=DirectedAngle(A,B,C)'
  const anglePaths = source => source.split('\n').filter(line => /^path a(?:_\d+)? =/.test(line))
  const original = anglePaths(exportSource(construction))
  const arrowSize = { value: 200, unit: '%' }
  const scaled = anglePaths(exportSource(construction, { ...settings, arrowSize }))
  assert.equal(scaled.length, 2)
  assert.equal(scaled[0], original[0])
  assert.notEqual(scaled[1], original[1])
  const symbolic = exportSource(construction, { ...settings, symbolic: true, arrowSize })
  assert.match(symbolic, /draw\(angleArrow\(/)
})

test('angle size scales the angle arc and equality marker size scales its ticks', () => {
  const construction = 'A=(1,0)\nB=(0,0)\nC=(1,1)\na=Angle(A,B,C)'
  function exportMarked(options) {
    const drawing = scene(construction, options.symbolic)
    const angle = drawing.objects.find(object => object.name === 'a')
    angle.attributes = { ...defaultAttributes, markerStyle: 'ticks' }
    return asymptoteSource(measureContext(), drawing, { ...settings, ...options })
  }
  const arc = source => source.match(/^path a = .*$/m)?.[0]
  const tick = source => source.match(/^path a_2 = .*$/m)?.[0]
  const standard = exportMarked({})
  const largeArc = exportMarked({ angleSize: { value: 200, unit: '%' } })
  const largeTick = exportMarked({ markerSize: { value: 200, unit: '%' } })
  assert.ok(arc(standard) && tick(standard))
  assert.notEqual(arc(largeArc), arc(standard))
  assert.equal(arc(largeTick), arc(standard))
  assert.notEqual(tick(largeTick), tick(standard))
})

test('disabling automatic angle sizing keeps the same radius for acute and obtuse angles in exports', async t => {
  const { getSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))
  const previous = getSettings()
  t.after(() => updateSettings(previous))
  const construction = 'a=Angle((1,0),(0,0),(2,1))\nb=Angle((1,0),(0,0),(-2,1))'
  const radii = (symbolic) => {
    const source = exportSource(construction, { ...settings, symbolic })
    return symbolic ? [...source.matchAll(/^real [ab]Radius = (.+);$/gm)].map(match => match[1]) :
      [...source.matchAll(/^path [ab] = arc\((?:\([^)]*\)|\w+), ([\d.]+),/gm)].map(match => match[1])
  }
  const [acute, obtuse] = radii(false)
  assert.ok(Number(acute) > Number(obtuse))
  updateSettings({ ...previous, canvas: { ...previous.canvas, autoAngleSize: false } })
  assert.deepEqual(radii(false), [obtuse, obtuse])
  const fixed = radii(true)
  assert.equal(fixed.length, 2)
  assert.match(fixed[0], /^[\d.*]+$/)
  assert.equal(fixed[0], fixed[1])
})

test('physical arrow lengths, angle radii, and mark lengths stay fixed at different export scales', () => {
  const construction = 'A=(1,0)\nB=(0,0)\nC=(1,1)\na=DirectedAngle(A,B,C)\ns=Segment(A,B)'
  const sizes = { arrowSize: { value: 0.1, unit: 'in' }, angleSize: { value: 14.4, unit: 'bp' },
    markerSize: { value: 0.127, unit: 'cm' }, axes: { ...defaultAsymptoteAxes(), visible: true } }
  const points = line => [...line.matchAll(/\((-?[\d.]+), (-?[\d.]+)\)/g)].map(([, x, y]) => [Number(x), Number(y)])
  for (const [unitSizeCm, factor] of [[2.54, 1], [5.08, 2]]) {
    const drawing = scene(construction, true)
    drawing.objects.find(object => object.name === 's').attributes = { ...defaultAttributes, markerStyle: 'ticks' }
    const options = { ...settings, ...sizes, unitSizeCm }
    const numeric = asymptoteSource(measureContext(), drawing, options)
    assert.match(numeric, /Arrow\(size=7\.2\)/)
    const radius = Number(numeric.match(/^path a = arc\(B, ([\d.]+),/m)?.[1])
    assert.ok(Math.abs(radius * factor - 0.2) < 1e-10)
    const [tip, tail] = points(numeric.match(/^path a_2 = .*$/m)[0]).slice(1)
    const arrowDepth = ((tail[0] - tip[0]) - (tail[1] - tip[1])) / Math.SQRT2
    assert.ok(Math.abs(arrowDepth * factor - 0.1) < 2e-5)
    const [first, last] = points(numeric.match(/^draw\(.*\/\/ Marker for Segment s$/m)[0])
    assert.ok(Math.abs(Math.hypot(last[0] - first[0], last[1] - first[1]) * factor - 0.05) < 1e-10)

    const symbolic = asymptoteSource(measureContext(), drawing, { ...options, symbolic: true })
    assert.match(symbolic, /Arrow\(size=7\.2\)/)
    assert.ok(symbolic.includes(`real aRadius = ${0.2 / factor};`))
    assert.ok(symbolic.includes(`draw(angleArrow(a, a.sweep, aRadius, ${0.1 / factor}),`))
  }
})

test('repeated drawing styles appear once and each command identifies its geometry', () => {
  const source = exportSource('A=(0,0)\nB=(3,0)\nC=(0,3)\ns=Segment(A,B)\nt=Segment(B,C)\nc=Circle(A,2)')
  assert.equal((source.match(/linewidth\(2\*px\)/g) ?? []).length, 1)
  assert.equal((source.match(/linewidth\(8\*px\)/g) ?? []).length, 1)
  assert.match(source, /^pen curvePen = black1\+linewidth\(2\*px\);$/m)
  assert.match(source, /^pen pointPen = black1\+linewidth\(8\*px\);$/m)
  assert.match(source, /^draw\(A--B, curvePen\); \/\/ Segment s$/m)
  assert.match(source, /^draw\(circle\(A, 2\), curvePen\); \/\/ Circle c$/m)
  assert.match(source, /^dotLabel\("\$A\$", A, .*, pointPen\); \/\/ Point A$/m)
  assert.equal((source.match(/dot\(outlinedLabel\(/g) ?? []).length, 1, 'outline boilerplate lives in the helper')
  const commands = source.slice(source.indexOf('// Drawing')).split('\n').filter(line => /^(draw|fill|filldraw|dot|dotLabel|label)\(/.test(line))
  assert.ok(commands.every(command => /; \/\/ (?:Label )?(Segment|Circle|Point) /.test(command)))
})

test('shared pens and label helpers avoid collisions with construction identifiers', () => {
  const source = exportSource('curvePen=(0,0)\npointPen=(2,0)\ndotLabel=(0,2)\na=Segment(curvePen,pointPen)\nb=Segment(pointPen,dotLabel)')
  assert.match(source, /^pair curvePen =/m)
  assert.match(source, /^pen curvePen_2 =/m)
  assert.match(source, /^pen pointPen_2 =/m)
  assert.match(source, /^void dotLabel_2\(/m)
  assert.match(source, /^dotLabel_2\("\$dotLabel\$", dotLabel, /m)
  assert.doesNotMatch(source, /[\u0001\u0002]/)
})

test('outermost arrows are slightly larger and symmetric at both ends', async () => {
  const { lineArrowPaths } = await import(moduleUrl('src/canvas/rendering/line-arrows.ts'))
  const geometry = { kind: 'line', line: { a: 0, b: 1, c: 0 }, inequality: { axis: 'x', min: -2, max: 2 } }
  for (const [thickness, size] of [[1.25, 7], [2, 8]]) {
    const paths = lineArrowPaths(geometry, view, { ...defaultAttributes, thickness, lineExtent: { mode: 'outermost' } })
    assert.equal(paths.length, 2)
    for (const path of paths) {
      const [a, tip, b] = path.points
      assert.ok(Math.abs(Math.abs(a.x - tip.x) * view.scale - size) < 1e-12)
      assert.ok(Math.abs(Math.abs(a.y - tip.y) * view.scale - size * 0.45) < 1e-12)
      assert.equal(a.x, b.x); assert.equal(a.y, -b.y)
    }
  }
})
