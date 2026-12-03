/* Binds inline HSB sliders and hex editing without opening a native dialog. */
import { validColor } from '../../presentation/recent-colors'
import { colorToHsb, hsbToColor, type Hsb } from './color-values'

export function createColorEditor(root: HTMLElement, onChange: (color: string) => void, onAdd: (color: string) => void) {
  const custom = root.querySelector<HTMLInputElement>('.attributes-custom-color')!
  const preview = root.querySelector<HTMLElement>('.attributes-color-preview')!
  const add = root.querySelector<HTMLButtonElement>('.attributes-color-add')!
  const inputs = {
    hue: root.querySelector<HTMLInputElement>('.attributes-color-hue')!,
    saturation: root.querySelector<HTMLInputElement>('.attributes-color-saturation')!,
    brightness: root.querySelector<HTMLInputElement>('.attributes-color-brightness')!,
  }
  const events = new AbortController()
  const options = { signal: events.signal }
  let hsb: Hsb = { hue: 0, saturation: 0, brightness: 20 }
  let current = '#333333', disabled = false, typing = false, saved = false

  function syncAdd() {
    const invalid = !validColor(custom.value)
    custom.setAttribute('aria-invalid', String(invalid))
    add.disabled = disabled || invalid || saved
    add.textContent = saved ? 'In toolkit' : 'Add to toolkit'
  }

  function sync(color: string, hidden: boolean, inToolkit = false) {
    current = color.toLowerCase()
    disabled = hidden
    saved = inToolkit
    // Keep the chosen hue through gray/black and avoid rounding during slider drags.
    if (hsbToColor(hsb) !== current) hsb = colorToHsb(current)
    if (!typing) custom.value = current
    custom.disabled = hidden
    preview.style.setProperty('--color', current)
    preview.setAttribute('aria-label', `Color preview ${current}`)
    syncAdd()
    for (const key of ['hue', 'saturation', 'brightness'] as const) {
      inputs[key].value = String(hsb[key])
      inputs[key].disabled = hidden
      inputs[key].setAttribute('aria-valuetext', `${Math.round(hsb[key])}${key === 'hue' ? '°' : '%'}`)
    }
    inputs.saturation.style.setProperty('--color-start', hsbToColor({ ...hsb, saturation: 0, brightness: 100 }))
    inputs.saturation.style.setProperty('--color-end', hsbToColor({ ...hsb, saturation: 100, brightness: 100 }))
    inputs.brightness.style.setProperty('--color-end', hsbToColor({ ...hsb, brightness: 100 }))
  }

  for (const key of ['hue', 'saturation', 'brightness'] as const) {
    const input = inputs[key]
    const update = () => {
      if (disabled) return
      const value = Number(input.value), max = key === 'hue' ? 360 : 100
      if (!Number.isFinite(value) || value < 0 || value > max) return
      hsb[key] = value
      const color = hsbToColor(hsb)
      sync(color, disabled)
      onChange(color)
    }
    input.addEventListener('input', update, options)
    input.addEventListener('change', update, options)
  }

  function updateHex(commit: boolean) {
    syncAdd()
    if (disabled || !validColor(custom.value)) return
    typing = !commit
    try { onChange(custom.value.toLowerCase()) }
    finally { typing = false }
    if (commit) sync(current, disabled, saved)
  }
  custom.addEventListener('input', () => updateHex(false), options)
  custom.addEventListener('change', () => updateHex(true), options)
  custom.addEventListener('blur', () => sync(current, disabled, saved), options)
  add.addEventListener('click', () => { if (!add.disabled) onAdd(current) }, options)

  return { sync, dispose() { events.abort() } }
}
