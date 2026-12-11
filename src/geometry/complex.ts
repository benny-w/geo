/* Finite complex arithmetic. The Euclidean metric uses bilinear products;
 * conjugation is reserved for numerical norms and projective distances. */
export interface Complex { re: number; im: number }
export type Scalar = Complex | number
export const c = (re: number, im = 0): Complex => {
  if (!Number.isFinite(re) || !Number.isFinite(im)) throw new Error('Undefined complex value.')
  return { re, im }
}
export const complex = (z: Scalar): Complex => typeof z === 'number' ? c(z) : z
export const add = (a: Scalar, b: Scalar): Complex => { const x = complex(a), y = complex(b); return c(x.re + y.re, x.im + y.im) }
export const neg = (a: Scalar): Complex => { const z = complex(a); return c(-z.re, -z.im) }
export const sub = (a: Scalar, b: Scalar): Complex => add(a, neg(b))
export const abs = (a: Scalar): number => { const z = complex(a); return Math.hypot(z.re, z.im) }
export const mul = (a: Scalar, b: Scalar): Complex => {
  const x = complex(a), y = complex(b); return c(x.re * y.re - x.im * y.im, x.re * y.im + x.im * y.re)
}
export const div = (a: Scalar, b: Scalar): Complex => {
  const x = complex(a), y = complex(b), scale = Math.max(Math.abs(y.re), Math.abs(y.im))
  if (!scale) throw new Error('Division by zero.')
  const re = y.re / scale, im = y.im / scale, norm = re * re + im * im
  return c((x.re / scale * re + x.im / scale * im) / norm, (x.im / scale * re - x.re / scale * im) / norm)
}
export const sqrt = (a: Scalar): Complex => {
  const z = complex(a), r = abs(z)
  if (!r) return c(0)
  const re = Math.sqrt(r / 2 + Math.abs(z.re) / 2)
  return z.re >= 0 ? c(re, z.im / (2 * re)) : c(Math.abs(z.im) / (2 * re), (z.im < 0 ? -1 : 1) * re)
}
export const exp = (a: Scalar): Complex => { const z = complex(a), r = Math.exp(z.re); return c(r * Math.cos(z.im), r * Math.sin(z.im)) }
export const log = (a: Scalar): Complex => { const z = complex(a); return c(Math.log(abs(z)), Math.atan2(z.im, z.re)) }
export const pow = (a: Scalar, b: Scalar): Complex => {
  const exponent = complex(b)
  if (!exponent.im && Number.isInteger(exponent.re)) {
    let n = Math.abs(exponent.re), base = complex(a), result = c(1)
    while (n) { if (n % 2) result = mul(result, base); n = Math.floor(n / 2); if (n) base = mul(base, base) }
    return exponent.re < 0 ? div(1, result) : result
  }
  if (!abs(a) && !exponent.im && exponent.re > 0) return c(0)
  return exp(mul(b, log(a)))
}
export const sin = (a: Scalar): Complex => { const z = complex(a); return c(Math.sin(z.re) * Math.cosh(z.im), Math.cos(z.re) * Math.sinh(z.im)) }
export const cos = (a: Scalar): Complex => { const z = complex(a); return c(Math.cos(z.re) * Math.cosh(z.im), -Math.sin(z.re) * Math.sinh(z.im)) }
export const sum = (values: readonly Scalar[]): Complex => values.reduce<Complex>((s, z) => add(s, z), c(0))
