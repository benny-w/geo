/* Human-readable command names, independent of their source-code spellings. */
const specialNames: Readonly<Record<string, string>> = {
  sqrt: 'Square Root',
  abs: 'Absolute Value',
  Sin: 'Sine', Cos: 'Cosine', Tan: 'Tangent', Sec: 'Secant', Csc: 'Cosecant', Cot: 'Cotangent',
  Arcsin: 'Inverse Sine', Arccos: 'Inverse Cosine', Arctan: 'Inverse Tangent',
  Arcsec: 'Inverse Secant', Arccsc: 'Inverse Cosecant', Arccot: 'Inverse Cotangent',
  Sinh: 'Hyperbolic Sine', Cosh: 'Hyperbolic Cosine', Tanh: 'Hyperbolic Tangent',
  Sech: 'Hyperbolic Secant', Csch: 'Hyperbolic Cosecant', Coth: 'Hyperbolic Cotangent',
  Arcsinh: 'Inverse Hyperbolic Sine', Arccosh: 'Inverse Hyperbolic Cosine', Arctanh: 'Inverse Hyperbolic Tangent',
  Arcsech: 'Inverse Hyperbolic Secant', Arccsch: 'Inverse Hyperbolic Cosecant', Arccoth: 'Inverse Hyperbolic Cotangent',
}

export function commandName(command: string): string {
  return specialNames[command] ?? command.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
}
