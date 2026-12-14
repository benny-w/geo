/* Portable command bindings, recording, legacy defaults, and native key protection. */
import { menuToolbarButtons, selectMode } from './toolbar'

export interface Shortcut { keys: string; tool: string }
export const actionShortcutTargets = [
  { id: 'action:settings', label: 'Open settings', group: 'Workspace', description: 'Open the settings dialog to change browser preferences.' },
  { id: 'action:projects', label: 'Open Projects', group: 'Workspace', description: 'Open the file explorer for projects and folders.' },
  { id: 'action:configuration', label: 'Configuration wizard', group: 'Wizards', description: 'Open the configuration wizard for conditions and restrictions.' },
  { id: 'action:inversion', label: 'Inversion wizard', group: 'Wizards', description: 'Open the inversion wizard for an existing center point.' },
  { id: 'action:moving-points', label: 'Method of Moving Points', group: 'Wizards', description: 'Calculate animation degree bounds for a point on a fixed path.' },
  { id: 'action:asymptote', label: 'Asymptote wizard', group: 'Wizards', description: 'Open the Asymptote preview and export wizard.' },
  { id: 'action:renaming', label: 'Renaming wizard', group: 'Wizards', description: 'Edit object names and labels together.' },
  { id: 'action:note', label: 'Insert note', group: 'Notes & images', description: 'Insert a canvas note and start editing its text.' },
  { id: 'action:image', label: 'Insert image', group: 'Notes & images', description: 'Choose an image file to insert into the canvas.' },
  { id: 'action:rename', label: 'Rename object', group: 'Object attributes', description: 'Rename the selected object and update its references.' },
  { id: 'action:labels', label: 'Toggle labels', group: 'Object attributes', description: 'Show or hide labels for the selected objects.' },
  { id: 'action:color', label: 'Change color', group: 'Object attributes', description: 'Open the color picker for the selected objects.' },
  { id: 'action:extent', label: 'Toggle line extent', group: 'Object attributes', description: 'Toggle Limit line to outermost points for selected infinite lines.' },
  { id: 'action:visibility', label: 'Toggle visibility', group: 'Object attributes', description: 'Show or hide all selected objects in one undo step.' },
  { id: 'action:lock', label: 'Toggle point lock', group: 'Object attributes', description: 'Lock or unlock selected free points in one undo step.' },
  { id: 'action:attributes', label: 'Object attributes', group: 'Object attributes', description: 'Open all appearance controls for the selected objects.' },
  { id: 'action:fit', label: 'Fit all', group: 'View', description: 'Frame all visible objects in the canvas.' },
  { id: 'action:axes', label: 'Toggle axes', group: 'View', description: 'Show or hide the coordinate axes.' },
]
export const shortcutTargets = [
  { ...selectMode, group: 'Modes' },
  ...actionShortcutTargets,
  ...[...menuToolbarButtons].sort((a, b) => a.label.localeCompare(b.label)).map(tool => ({ ...tool, group: 'Tools' })),
].map(target => ({ command: undefined as string | undefined, ...target }))
export function shortcutTarget(id: string) { return shortcutTargets.find(target => target.id === id) }

export const legacyDefaultShortcuts: readonly Shortcut[] = [
  ['v', 'pointer'], ['p', 'point'], ['i', 'intersect'], ['m', 'center'],
  ['l', 'line'], ['s', 'segment'], ['Shift+s', 'segmentLength'], ['r', 'ray'],
  ['n', 'perpendicular'], ['Shift+n', 'parallel'], ['b', 'perpendicularBisector'],
  ['Shift+b', 'angleBisector'], ['t', 'tangent'], ['Shift+p', 'polar'],
  ['g', 'polygon'], ['c', 'circle'], ['Shift+c', 'circleRadius'], ['Alt+c', 'circleThree'],
  ['q', 'conic'], ['e', 'ellipse'], ['h', 'hyperbola'], ['Shift+q', 'parabola'],
  ['a', 'angle'], ['d', 'distance'], ['f', 'reflect'], ['Shift+f', 'foot'],
].map(([keys, tool]) => ({ keys, tool }))

export const previousDefaultShortcuts: readonly Shortcut[] = [
  ['v', 'pointer'], ['p', 'point'], ['Shift+i', 'intersect'], ['Shift+m', 'center'],
  ['Shift+l', 'line'], ['s', 'segment'], ['6', 'segmentLength'], ['Shift+r', 'ray'],
  ['n', 'perpendicular'], ['Shift+n', 'parallel'], ['b', 'perpendicularBisector'],
  ['Shift+b', 'angleBisector'], ['t', 'tangent'], ['Shift+p', 'polar'],
  ['g', 'polygon'], ['Shift+c', 'circle'], ['2', 'circleRadius'], ['3', 'circleThree'],
  ['q', 'conic'], ['e', 'ellipse'], ['Shift+h', 'hyperbola'], ['4', 'parabola'],
  ['a', 'angle'], ['d', 'distance'], ['f', 'reflect'], ['Shift+f', 'foot'],
  ['r', 'command:Restrict'],
].map(([keys, tool]) => ({ keys: `Mod+Alt+${keys}`, tool }))

export const defaultShortcuts: readonly Shortcut[] = [
  ['v', 'pointer'], ['p', 'point'], ['i', 'intersect'], ['m', 'center'],
  ['l', 'line'], ['s', 'segment'], ['Shift+s', 'segmentLength'], ['r', 'ray'],
  ['n', 'perpendicular'], ['Shift+n', 'parallel'], ['b', 'perpendicularBisector'],
  ['Shift+b', 'angleBisector'], ['t', 'tangent'], ['Alt+p', 'polar'],
  ['g', 'polygon'], ['c', 'circle'], ['Shift+c', 'circleRadius'], ['Alt+c', 'circleThree'],
  ['q', 'conic'], ['e', 'ellipse'], ['h', 'hyperbola'], ['Shift+q', 'parabola'],
  ['a', 'angle'], ['d', 'distance'], ['Shift+f', 'reflect'], ['Alt+f', 'foot'],
  ['Alt+r', 'command:Restrict'],
  ['Shift+w', 'action:configuration'], ['Shift+i', 'action:inversion'], ['Shift+e', 'action:asymptote'],
  ['Shift+m', 'action:moving-points'], ['Shift+j', 'action:renaming'],
  ['Shift+o', 'action:note'], ['Shift+u', 'action:image'],
  ['Enter', 'action:rename'], ['Shift+l', 'action:labels'], ['Shift+k', 'action:color'],
  ['Shift+r', 'action:extent'], ['Shift+h', 'action:visibility'], ['Shift+x', 'action:lock'], ['Shift+p', 'action:attributes'],
  ['f', 'action:fit'], ['Shift+g', 'action:axes'], ['Alt+s', 'action:settings'], ['Alt+o', 'action:projects'],
].map(([keys, tool]) => ({ keys, tool }))

export const standardShortcuts = [
  { group: 'Editing & clipboard', label: 'Undo', keys: 'Mod+z' },
  { group: 'Editing & clipboard', label: 'Redo', keys: 'Mod+Shift+z / Ctrl+y' },
  { group: 'Editing & clipboard', label: 'Select all', keys: 'Mod+a' },
  { group: 'Editing & clipboard', label: 'Copy / cut objects', keys: 'Mod+c / Mod+x' },
  { group: 'Editing & clipboard', label: 'Paste objects or images', keys: 'Mod+v' },
  { group: 'Editing & clipboard', label: 'Delete selection', keys: 'Backspace / Delete' },
  { group: 'Navigation & construction', label: 'Search tools', keys: 'Mod+k' },
  { group: 'Navigation & construction', label: 'Reset construction / return to Select', keys: 'Escape' },
  { group: 'Navigation & construction', label: 'Nudge selected point', keys: 'Arrow keys' },
  { group: 'Navigation & construction', label: 'Nudge by finer steps', keys: 'Shift+Arrow keys' },
  { group: 'Editor', label: 'Accept function suggestion', keys: 'Tab' },
  { group: 'Editor', label: 'Complete closing brackets', keys: 'Enter' },
  { group: 'Editor', label: 'Toggle comments', keys: 'Mod+/' },
]

function parseShortcut(text: string): string | undefined {
  const parts = text.trim().toLowerCase().replace(/ctrl\s*\/\s*⌘/g, 'mod').split('+').map(part => part.trim())
  const key = parts.pop()
  const modifiers = parts.map(part => ['ctrl', 'control', 'meta', 'cmd', 'command', '⌘'].includes(part) ? 'mod' :
    ['option', 'opt', '⌥'].includes(part) ? 'alt' : part)
  if (!key || !/^(?:[a-z0-9]|enter|f[1-9]|f1[0-2])$/.test(key) ||
    modifiers.some(part => !['mod', 'shift', 'alt'].includes(part)) || new Set(modifiers).size !== modifiers.length) return
  return `${modifiers.includes('mod') ? 'Mod+' : ''}${modifiers.includes('alt') ? 'Alt+' : ''}${modifiers.includes('shift') ? 'Shift+' : ''}${key === 'enter' ? 'Enter' : key}`
}

function reservedShortcutReason(keys: string): string | undefined {
  const parts = keys.split('+'), key = parts.pop()!
  if (key === 'f5') return 'reloading the page'
  if (key === 'f11') return 'browser fullscreen'
  if (key === 'f12') return 'browser developer tools'
  if (!parts.includes('Mod')) return
  if (!parts.includes('Alt')) {
    const actions: Record<string, string> = {
      a: 'Select all', c: 'Copy', x: 'Cut', v: 'Paste', z: 'Undo / Redo', y: 'Redo',
      t: 'opening or restoring browser tabs', w: 'closing browser tabs or windows',
      n: 'opening browser windows', l: 'the browser address bar', q: 'quitting or logging out',
    }
    if (actions[key]) return actions[key]
    if (keys === 'Mod+k') return 'Search tools'
    if (!parts.includes('Shift') && key === '0') return 'resetting browser zoom'
    if (!parts.includes('Shift') && /^[1-9]$/.test(key)) return 'browser tab navigation'
    if (parts.includes('Shift') && ['3', '4', '5'].includes(key)) return 'screen capture on macOS'
  } else {
    const actions: Record<string, string> = {
      'Mod+Alt+c': 'browser developer tools', 'Mod+Alt+i': 'browser developer tools',
      'Mod+Alt+j': 'the browser JavaScript console', 'Mod+Alt+h': 'hiding other applications on macOS',
      'Mod+Alt+m': 'minimizing application windows on macOS',
      'Mod+Alt+Shift+q': 'logging out of macOS', 'Mod+Alt+Shift+v': 'Paste and match style',
      'Mod+Alt+Shift+s': 'Save as',
    }
    return actions[keys]
  }
}

export function shortcutProblem(text: string): string | undefined {
  const keys = parseShortcut(text)
  if (!keys) return 'Use a letter, digit, Enter, or F1–F12, optionally with Command/Ctrl, Alt/Option, or Shift.'
  const reason = reservedShortcutReason(keys)
  if (reason) return `Reserved for ${reason}.`
}

export function normalizeShortcut(text: string): string | undefined {
  const keys = parseShortcut(text)
  return keys && !reservedShortcutReason(keys) ? keys : undefined
}

// Keep reserved combinations intact so the recorder can explain their conflicts.
export function shortcutForEvent(event: KeyboardEvent): string | undefined {
  if (event.isComposing || event.repeat || event.ctrlKey && event.metaKey || event.getModifierState?.('AltGraph')) return
  const code = event.code ?? ''
  const key = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : /^Digit[0-9]$/.test(code) ? code.slice(5) : event.key.toLowerCase()
  return parseShortcut(`${event.ctrlKey || event.metaKey ? 'Mod+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${key}`)
}

export function isTextInput(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  const tag = element?.tagName?.toLowerCase() ?? (element as unknown as { tag?: string })?.tag
  return ['input', 'textarea', 'select'].includes(tag ?? '') || !!element?.isContentEditable || isShortcutDialog(target) ||
    !!element?.closest?.('[contenteditable="true"]')
}
export function isShortcutDialog(target: EventTarget | null): boolean {
  return !!(target as HTMLElement | null)?.closest?.('[role="dialog"], dialog')
}

// Modified construction shortcuts remain available in the program editor, but never consume
// typing or native editing keys in search, properties, sliders, or other fields.
export function isOtherTextInput(target: EventTarget | null): boolean {
  return isTextInput(target) && (target as HTMLElement | null)?.id !== 'equations'
}
