/* Sentence-case function labels, independent of their source-code spellings. */
const specialNames: Readonly<Record<string, string>> = {
  Center: 'Midpoint or center', AngleBisector: 'Internal angle bisector', Polar: 'Polar or pole',
  Conic: 'Conic through five points', Foot: 'Perpendicular foot',
  NinePointCenter: 'Nine-point center', DeLongchampsPoint: 'De Longchamps point',
  Dot: 'Dot product', Cross: 'Cross product',
  sqrt: 'Square root', abs: 'Absolute value',
  Sin: 'Sine', Cos: 'Cosine', Tan: 'Tangent (trigonometric)', Sec: 'Secant', Csc: 'Cosecant', Cot: 'Cotangent',
  Arcsin: 'Inverse sine', Arccos: 'Inverse cosine', Arctan: 'Inverse tangent',
  Arcsec: 'Inverse secant', Arccsc: 'Inverse cosecant', Arccot: 'Inverse cotangent',
  Sinh: 'Hyperbolic sine', Cosh: 'Hyperbolic cosine', Tanh: 'Hyperbolic tangent',
  Sech: 'Hyperbolic secant', Csch: 'Hyperbolic cosecant', Coth: 'Hyperbolic cotangent',
  Arcsinh: 'Inverse hyperbolic sine', Arccosh: 'Inverse hyperbolic cosine', Arctanh: 'Inverse hyperbolic tangent',
  Arcsech: 'Inverse hyperbolic secant', Arccsch: 'Inverse hyperbolic cosecant', Arccoth: 'Inverse hyperbolic cotangent',
}

export function commandName(command: string): string {
  const words = command.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').split(' ')
  return specialNames[command] ?? words.map((word, index) =>
    index === 0 || properNames.has(word) ? word : word.toLowerCase()).join(' ')
}

const properNames = new Set(['Brocard', 'Kiepert', 'Jerabek', 'Napoleon'])
