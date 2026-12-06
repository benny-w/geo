/* Physical dimensions are converted through PostScript points, as used by Asymptote. */
export const sizeUnits = ['%', 'px', 'pt', 'bp', 'pc', 'mm', 'cm', 'in'] as const
export type SizeUnit = typeof sizeUnits[number]
export interface ExportSize { value: number; unit: SizeUnit }
const pointsPerUnit = { px: 0.75, pt: 72 / 72.27, bp: 1, pc: 12 * 72 / 72.27, mm: 72 / 25.4, cm: 72 / 2.54, in: 72 }

export function sizeInPixels(size: ExportSize, defaultPixels: number): number {
  return size.unit === '%' ? defaultPixels * size.value / 100 : size.value * pointsPerUnit[size.unit] / 0.75
}

export function convertSize(size: ExportSize, unit: SizeUnit, defaultPixels: number): ExportSize {
  const pixels = sizeInPixels(size, defaultPixels)
  return { value: unit === '%' ? pixels / defaultPixels * 100 : pixels * 0.75 / pointsPerUnit[unit], unit }
}

export const formatExportSize = (value: number) => String(Number(value.toPrecision(4)))
