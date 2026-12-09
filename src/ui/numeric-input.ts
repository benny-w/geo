/* Shared finite numeric-field validation; callers own commit and preview policies. */
export function numericInputValue(input: HTMLInputElement, min = -Infinity, max = Infinity, integer = false): number | undefined {
  const value = input.value.trim() ? Number(input.value) : NaN
  const valid = Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value))
  input.setAttribute('aria-invalid', String(!valid))
  return valid ? value : undefined
}
