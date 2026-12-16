export const renamingFilterOptions = [
  { value: 'point', label: 'Points' },
  { value: 'curve', label: 'Curves' },
  { value: 'region', label: 'Polygons & regions' },
  { value: 'angle', label: 'Angles' },
  { value: 'slider', label: 'Sliders' },
  { value: 'measurement', label: 'Measurements' },
] as const

export type RenamingFilter = typeof renamingFilterOptions[number]['value']
