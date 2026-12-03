/* Translate the app's label syntax into ordinary, safely escaped TeX math. */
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

export function texLabel(text: string): string {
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

// Asymptote preserves TeX backslashes in quoted strings; JSON escaping would
// double them and turn commands such as \prime into printed words.
export const asyString = (text: string) => `"${text.replace(/"/g, '\\"')}"`
