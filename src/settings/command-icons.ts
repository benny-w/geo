/* Reuse geometry icons and bundled Lucide symbols for related command families. */
const families: readonly [string, readonly string[]][] = [
  ['triangle', ['Triangle', 'BrocardPoint', 'Circumcenter', 'Incenter', 'Excenter', 'Orthocenter', 'Centroid', 'Mittenpunkt', 'IsogonalConjugate',
    'TriangleCenter', 'IdentifyCenter', 'NinePointCenter', 'SymmedianPoint', 'GergonnePoint', 'NagelPoint',
    'SpiekerCenter', 'FeuerbachPoint', 'FirstIsogonicCenter', 'SecondIsogonicCenter', 'FirstIsodynamicPoint',
    'SecondIsodynamicPoint', 'FirstNapoleonPoint', 'SecondNapoleonPoint', 'ClawsonPoint', 'DeLongchampsPoint',
    'SchifflerPoint', 'ExeterPoint', 'BrocardMidpoint', 'BevanPoint', 'KosnitaPoint', 'PrasolovPoint',
    'ThirdBrocardPoint', 'TarryPoint', 'SteinerPoint', 'ParryPoint', 'KiepertHyperbolaCenter', 'JerabekHyperbolaCenter',
    'IsoperimetricPoint', 'EqualDetourPoint', 'ApolloniusPoint', 'BrocardCircleCenter', 'SchouteCenter', 'FermatPoint']],
  ['chart-spline', ['Sin', 'Cos', 'Tan', 'Sec', 'Csc', 'Cot', 'Arcsin', 'Arccos', 'Arctan', 'Arcsec', 'Arccsc', 'Arccot',
    'Sinh', 'Cosh', 'Tanh', 'Sech', 'Csch', 'Coth', 'Arcsinh', 'Arccosh', 'Arctanh', 'Arcsech', 'Arccsch', 'Arccoth', 'Graph']],
  ['triangle', ['RegularPolygon', 'RegularPolygonByCenter', 'Region', 'Area', 'SignedArea', 'SectorArea', 'Vertex', 'Side']],
  ['radius', ['Radius', 'Diameter', 'Inradius', 'Circumradius']],
  ['circle-dot', ['Apollonius', 'ApolloniusList', 'Incircle', 'Excircle', 'Exsimilicenter', 'Insimilicenter', 'Focus', 'FocusList']],
  ['scan-line', ['RadicalAxis', 'RadicalCenter', 'Slope']],
  ['ruler', ['Length', 'Perimeter', 'Semiperimeter', 'ArcLength']],
  ['ratio', ['CrossRatio', 'AffineRatio', 'RatioPoint', 'HarmonicConjugate']],
  ['move-up-right', ['Dot', 'Cross', 'UnitVector', 'PerpendicularVector', 'Translate']],
  ['rotate-cw', ['Rotate']],
  ['git-compare-arrows', ['Invert', 'NegativeInvert', 'InversionImage']],
  ['crosshair', ['ClosestPoint', 'Midpoint']],
  ['sliders-horizontal', ['Slider']],
  ['square-radical', ['sqrt']],
  ['route', ['Trace']],
  ['scan', ['Restrict']],
]
const icons = new Map(families.flatMap(([icon, commands]) => commands.map(command => [command, icon] as const)))

const customIcons: Readonly<Record<string, string>> = {
  Restrict: 'restrict',
  Circumcenter: 'circumcenter',
  Incenter: 'incenter',
  Excenter: 'excenter',
  Orthocenter: 'orthocenter',
  TriangleCenter: 'triangle-center',
}

export function commandIcon(command: string): string {
  if (customIcons[command]) return `./icons/${customIcons[command]}.svg`
  if (['Circumcircle', 'Arc', 'ComplementArc', 'MinorArc', 'MajorArc'].includes(command)) return './icons/circle-three.gif'
  if (command === 'Intersect' || command === 'IntersectList') return './icons/intersect.svg'
  if (['Midpoint', 'ArcMidpoint', 'ComplementArcMidpoint', 'MinorArcMidpoint', 'MajorArcMidpoint'].includes(command)) return './icons/midpoint.svg'
  if (command === 'DirectedAngle' || command === 'InteriorAngles') return './icons/angle.svg'
  if (command.includes('Tangent')) return './icons/tangent.svg'
  return `./icons/lucide/${icons.get(command) ?? (command.startsWith('Is') ? 'check' : 'square-function')}.svg`
}
