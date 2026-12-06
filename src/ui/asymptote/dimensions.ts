/* Unit selectors preserve physical sizes when switching between relative and absolute dimensions. */
import type { AppearanceSettings } from '../../presentation/appearance-defaults'
import type { AsymptoteSettings } from '../../presentation/asymptote'
import { convertSize, formatExportSize, sizeUnits, type ExportSize, type SizeUnit } from '../../presentation/asymptote-units'

export function bindExportDimensions(element: HTMLElement, settings: () => AsymptoteSettings, defaults: () => AppearanceSettings,
  valid: (input: HTMLInputElement, min: number, max: number) => number | undefined, preview: () => void, signal: AbortSignal) {
  const controls = ([['point', 'pointSize', 'pointScale'], ['stroke', 'strokeWidth', 'strokeScale']] as const).map(([name, key, legacy]) => {
    const input = element.querySelector<HTMLInputElement>(`.asymptote-${name}-scale`)!
    const unit = element.querySelector<HTMLSelectElement>(`.asymptote-${name}-unit`)!
    const current = (): ExportSize => settings()[key] ?? { value: (settings()[legacy] ?? 1) * 100, unit: '%' }
    const render = () => { input.value = formatExportSize(current().value); unit.value = current().unit }
    input.addEventListener('input', () => {
      const value = valid(input, 0.000001, 1000000)
      if (value === undefined) return
      settings()[key] = { value, unit: current().unit }; preview()
    }, { signal })
    unit.addEventListener('change', () => {
      if (!sizeUnits.includes(unit.value as SizeUnit)) return
      const appearance = settings().appearance ?? defaults()
      settings()[key] = convertSize(current(), unit.value as SizeUnit, name === 'point' ? appearance.pointSize : appearance.thickness)
      render(); valid(input, 0.000001, 1000000); preview()
    }, { signal })
    return { render, input }
  })
  return { render() { controls.forEach(control => control.render()) }, inputs: controls.map(control => control.input) }
}
