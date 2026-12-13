import { exportDecorationScales, type AsymptoteSettings } from '../../presentation/asymptote'
import { axisMetrics } from './axes'
import { number } from './names'
import { asyString, texLabel } from './text'

export function symbolicAxesSource(bounds: { min: string; max: string }, settings: AsymptoteSettings,
  unique: (name: string) => string, color: (hex: string) => string, style: (expression: string, role: string) => string) {
  const axes = settings.axes
  if (!axes?.visible) return { definitions: [], drawing: [] }

  const name = unique('drawCoordinateAxes')
  const scale = (axes.scalePercent ?? 100) / 100
  const stroke = `${color('#555555')}+linewidth(0.6pt)`
  const dash = axes.style === 'dashed' ? '+linetype(new real[] {3pt, 2pt}, scale=false, adjust=false)' : ''
  const arrow = axes.style === 'arrows' ? `, Arrow(size=${number(axisMetrics.arrowLength * exportDecorationScales(settings).arrowScale)})` : ''
  const axisPen = style(stroke + dash, 'axisPen')
  const tickPen = axes.ticks ? style(stroke, 'axisPen') : ''
  const labelPen = axes.numbers || axes.labelX || axes.labelY ?
    style(`${color('#555555')}+fontsize(${number(axes.fontSizePt)})`, 'axisLabelPen') : ''
  const label = (text: string, position: string, align: 'S' | 'W') => {
    const markup = /[$\\]/.test(text) ? (text.includes('$') ? text : `$${text}$`) : texLabel(text)
    return `label(${asyString(markup)}, ${position}, ${align}, ${labelPen});`
  }
  // Axes retain the preview's responsive tick density as the crop is resized.
  const definitions = [
    `void ${name}(pair lower, pair upper) {`,
    `  pair origin = (${axes.origin.x}, ${axes.origin.y});`,
    '  bool horizontal = lower.y <= origin.y && origin.y <= upper.y;',
    '  bool vertical = lower.x <= origin.x && origin.x <= upper.x;',
  ]
  if (axes.ticks || axes.numbers || axes.labelX || axes.labelY) {
    definitions.push(`  real worldPoint = 2.54/72/${settings.unitSizeCm};`)
  }
  if (axes.grid || axes.ticks || axes.numbers) definitions.push(
    // Asymptote's ceil returns an int. Keep tick indices real for large ratios.
    '  real roundUp(real value) {',
    '    real fraction = fmod(value, 1);',
    '    return value-fraction+(fraction > 0 ? 1 : 0);',
    '  }',
    '  real[] tickOffsets(real low, real high, real center, real step) {',
    `    step *= max(1, roundUp((high-low)/step/${axisMetrics.maxIntervals}));`,
    '    real first = roundUp((low-center)/step), last = -roundUp((center-high)/step);',
    '    real[] offsets;',
    `    for (int i = 0; i <= ${axisMetrics.maxIntervals} && first+i <= last; ++i)`,
    '      offsets.push((first+i)*step);',
    '    return offsets;',
    '  }',
    `  real[] xs = tickOffsets(lower.x, upper.x, origin.x, ${axes.stepX * scale});`,
    `  real[] ys = tickOffsets(lower.y, upper.y, origin.y, ${axes.stepY * scale});`,
  )
  if (axes.numbers) definitions.push(
    '  string coordinateLabel(real offset) {',
    `    real value = offset/${scale};`,
    '    real magnitude = abs(value);',
    '    if (magnitude < 1e-6 || magnitude >= 1e21) {',
    '      string text = format("%.5g", value, locale="C");',
    '      return "$"+replace(text, "e-0", "e-")+"$";',
    '    }',
    '    int places = 4-floor(log10(magnitude));',
    '    if (places < 0) {',
    '      real unit = 10.0^(-places);',
    '      value = round(value/unit)*unit;',
    '      places = 0;',
    '    }',
    '    return "$"+format("%."+string(places)+"f", value, locale="C")+"$";',
    '  }',
  )
  if (axes.grid) {
    const gridPen = style(`${color('#dddddd')}+linewidth(0.3pt)`, 'gridPen')
    definitions.push(
      `  for (real x : xs) draw((origin.x+x, lower.y)--(origin.x+x, upper.y), ${gridPen});`,
      `  for (real y : ys) draw((lower.x, origin.y+y)--(upper.x, origin.y+y), ${gridPen});`,
    )
  }
  definitions.push(
    `  if (horizontal) draw((lower.x, origin.y)--(upper.x, origin.y), ${axisPen}${arrow});`,
    `  if (vertical) draw((origin.x, lower.y)--(origin.x, upper.y), ${axisPen}${arrow});`,
  )
  const tick = `${axisMetrics.tick}*worldPoint`
  const gap = `${axisMetrics.numberGap}*worldPoint`
  if (axes.ticks) definitions.push(
    `  if (horizontal) for (real x : xs) draw((origin.x+x, origin.y-${tick})--(origin.x+x, origin.y+${tick}), ${tickPen});`,
    `  if (vertical) for (real y : ys) draw((origin.x-${tick}, origin.y+y)--(origin.x+${tick}, origin.y+y), ${tickPen});`,
  )
  if (axes.numbers) definitions.push(
    `  if (horizontal) for (real x : xs) if (abs(x) > 1e-12) label(coordinateLabel(x), (origin.x+x, origin.y-${gap}), S, ${labelPen});`,
    `  if (vertical) for (real y : ys) if (abs(y) > 1e-12) label(coordinateLabel(y), (origin.x-${gap}, origin.y+y), W, ${labelPen});`,
  )
  if (axes.labelX) definitions.push(`  if (horizontal) ${label(axes.labelX,
    `(upper.x-${axisMetrics.labelInset}*worldPoint, origin.y+${axisMetrics.xLabelLift}*worldPoint)`, 'S')}`)
  if (axes.labelY) definitions.push(`  if (vertical) ${label(axes.labelY,
    `(origin.x-${axisMetrics.yLabelGap}*worldPoint, upper.y-${axisMetrics.labelInset}*worldPoint)`, 'W')}`)
  definitions.push('}')
  return { definitions, drawing: ['// Coordinate axes', `${name}(${bounds.min}, ${bounds.max});`] }
}
