/* Translate the app's label syntax into ordinary, safely escaped TeX math. */
import katex from 'katex'
import { latexLabelOptions, latexLabelParts } from '../rendering/latex-label'

const greek: Record<string, string> = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta',
  ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma',
  ς: 'varsigma', τ: 'tau', υ: 'upsilon', φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega',
  Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega',
}

function plain(text: string): string {
  return [...text].map(character => {
    if (greek[character]) return `\\${greek[character]}{}`
    if (character === '°') return '{}^{\\circ}'
    if (character === '∞') return '\\infty{}'
    if (character === '−') return '-'
    if (character === '×') return '\\times{}'
    if (character === '·') return '\\cdot{}'
    if (character === '\\') return '\\backslash{}'
    if (/[{}_$%#&]/.test(character)) return `\\${character}`
    if (character === '^') return '\\hat{}'
    if (/\s/.test(character)) return '\\ '
    return character
  }).join('')
}

function compactLabel(text: string): string {
  let result = '', end = 0
  const scripts = new Set<string>()
  for (const match of text.matchAll(/('+)|([_^])(?:\{([^{}]+)\}|([^{}_^\s])(?![\p{L}\p{N}]))/gu)) {
    const preceding = text.slice(end, match.index)
    if (preceding) { result += plain(preceding); scripts.clear() }
    const kind = match[1] ? '^' : match[2]
    if (scripts.has(kind)) { result = `{${result}}`; scripts.clear() }
    result += `${kind}{${match[1] ? '\\prime'.repeat(match[1].length) : plain(match[3] ?? match[4])}}`
    scripts.add(kind)
    end = match.index + match[0].length
  }
  return `$${result + plain(text.slice(end))}$`
}

const textEscapes: Record<string, string> = { '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' }
const exportMathOptions = { ...latexLabelOptions, trust: () => { throw new Error('Unsupported label command') } }

export function texLabel(text: string): string {
  const parts = latexLabelParts(text)
  if (!parts.some(part => part.math)) return compactLabel(text)
  try {
    return parts.map(part => {
      if (!part.math) return part.text.replace(/[\\^~{}_$%#&]/g, char => textEscapes[char] ?? `\\${char}`).replace(/\s/g, ' ')
      katex.renderToString(part.text, exportMathOptions)
      // Remove comments before appending the closing math delimiter on the same line.
      const math = part.text.replace(/(\\[\s\S])|%[^\r\n]*(?:\r\n?|\n|$)/g, '$1').replace(/[\r\n]/g, ' ')
      return `$${math}$`
    }).join('')
  } catch {
    return compactLabel(text)
  }
}

export const texAnglePrefix = (name?: string) => name ? `${texLabel(name)} $= ` : '$'

// Asymptote preserves TeX backslashes in quoted strings; JSON escaping would
// double them and turn commands such as \prime into printed words.
export function asyString(text: string): string {
  // Single-quoted Asymptote strings allow a TeX backslash immediately before a quote.
  if (text.includes('\\"')) return `'${text.replace(/[\\']/g, char => `\\${char}`)}'`
  return `"${text.replace(/"/g, '\\"')}"`
}
