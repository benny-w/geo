/* Toolbar catalog, default sections, and saved-layout validation. */
import { commandInstructions, constructionTools, toolInstructions, type ToolMode } from '../construction-tools'
import { isMenuFunction } from '../language/function-catalog'
import { canonicalFunctionNames } from '../language/builtins'
import { canonicalBuiltinFunction } from '../language/function-aliases'
import { commandName } from './command-names'
import { commandIcon } from './command-icons'
import { commandDescriptions } from './command-descriptions'

export interface ToolbarButton {
  id: string
  label: string
  icon: string
  description: string
  mode?: ToolMode
  command?: string
}
export interface ToolbarSection { name: string; buttons: string[] }

// The canvas selection mode is fixed outside the customizable tool catalog.
export const selectMode: ToolbarButton = {
  id: 'pointer', label: constructionTools.pointer.label, icon: `./icons/${constructionTools.pointer.icon}`,
  mode: 'pointer', description: toolInstructions.pointer,
}

const represented = new Set(['Point', ...Object.values(constructionTools).flatMap(tool => 'command' in tool ? [tool.command] : [])])
const tangentSelectors: Readonly<Record<string, string>> = {
  ApolloniusList: 'Apollonius', TangentList: 'Tangent', InternalTangentList: 'InternalTangent', ExternalTangentList: 'ExternalTangent',
}
export const toolbarButtons: readonly ToolbarButton[] = [
  ...Object.entries(constructionTools).filter(([mode]) => mode !== 'pointer').map(([mode, tool]) => ({
    id: mode, label: tool.label, icon: `./icons/${tool.icon}`,
    command: 'command' in tool ? tool.command : mode === 'point' ? 'Point' : undefined,
    mode: mode as ToolMode, description: toolInstructions[mode as ToolMode],
  })),
  ...canonicalFunctionNames.filter(name => !represented.has(name) && !tangentSelectors[name]).map(command => ({
    id: `command:${command}`, label: commandName(command), command,
    icon: commandIcon(command), description: `${commandDescriptions[command]}\n${commandInstructions(command)}`,
  })),
]
export const menuToolbarButtons = toolbarButtons.filter(button => !button.command || isMenuFunction(button.command))
const catalog = new Map(toolbarButtons.map(button => [button.id, button]))
function canonicalButtonId(id: string): string {
  if (!id.startsWith('command:')) return id
  const name = id.slice('command:'.length), builtin = canonicalBuiltinFunction(name)
  const canonical = tangentSelectors[builtin] ?? builtin
  if (catalog.has(id) && name === canonical) return id
  return toolbarButtons.find(button => button.command === canonical)?.id ?? id
}
export function toolbarButton(id: string): ToolbarButton | undefined { return catalog.get(canonicalButtonId(id)) }
export function functionTooltip(name: string): string {
  return commandDescriptions[name] ?? ''
}

export function defaultToolbar(): ToolbarSection[] {
  return [
    { name: 'Points', buttons: ['point', 'intersect', 'center'] },
    { name: 'Lines', buttons: ['line', 'segment', 'segmentLength', 'ray'] },
    { name: 'Related lines', buttons: ['perpendicular', 'parallel', 'perpendicularBisector', 'angleBisector', 'externalAngleBisector', 'tangent', 'polar'] },
    { name: 'Transformations', buttons: ['reflect', 'foot'] },
    { name: 'Polygons', buttons: ['polygon', 'command:RegularPolygon', 'command:RegularPolygonByCenter'] },
    { name: 'Circles', buttons: ['circle', 'circleRadius', 'circleThree'] },
    { name: 'Conics', buttons: ['conic', 'ellipse', 'hyperbola', 'parabola'] },
    { name: 'Measurements', buttons: ['angle', 'distance'] },
    { name: 'Triangle centers', buttons: ['command:Circumcenter', 'command:Incenter', 'command:Excenter', 'command:Orthocenter', 'command:TriangleCenter'] },
    { name: 'Restrictions', buttons: ['command:Restrict'] },
  ]
}

export function upgradeDefaultToolbar(sections: ToolbarSection[], includeExcenter = true, includeRestrictions = true): ToolbarSection[] {
  const defaults = defaultToolbar()
  const previous = defaults.slice(0, -1)
  const layouts = [defaults, ...(includeRestrictions ? [previous] : [])]
  if (includeExcenter) layouts.push(...[previous, defaults].map(layout => layout.map(section => ({
    ...section, buttons: section.buttons.filter(id => id !== 'command:Excenter'),
  }))))
  const candidates = layouts.flatMap(layout => [layout, layout.map(section => ({
    ...section, buttons: section.buttons.filter(id => id !== 'externalAngleBisector'),
  }))])
  return candidates.some(layout => JSON.stringify(sections) === JSON.stringify(layout)) ? defaults : sections
}

export function validateToolbar(value: unknown): ToolbarSection[] | undefined {
  if (!Array.isArray(value) || value.length > toolbarButtons.length) return
  const sections: ToolbarSection[] = []
  for (const section of value) {
    if (!section || typeof section !== 'object' || typeof section.name !== 'string' ||
      !section.name.trim() || section.name.length > 80 || !Array.isArray(section.buttons)) return
    const seen = new Set<string>(), originalIds = new Set<string>()
    const buttons: string[] = []
    for (const id of section.buttons) {
      if (typeof id !== 'string' || originalIds.has(id)) return
      originalIds.add(id)
      // Remove selection entries from older saved/imported layouts.
      if (id === selectMode.id) continue
      const canonical = canonicalButtonId(id)
      if (!catalog.has(canonical)) return
      // Older layouts could include both an alias and its canonical function.
      if (seen.has(canonical)) continue
      seen.add(canonical); buttons.push(canonical)
    }
    // Preserve intentional empty sections, but remove obsolete selection-only ones.
    if (buttons.length || !section.buttons.length) sections.push({ name: section.name.trim(), buttons })
  }
  return sections
}
