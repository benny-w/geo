/* Portable command bindings, recording, legacy defaults, and native key protection. */
import { toolbarButtons } from './toolbar'

export interface Shortcut { keys: string; tool: string }
export const shortcutTargets = [...toolbarButtons].sort((a, b) => a.label.localeCompare(b.label))

export const legacyDefaultShortcuts: readonly Shortcut[] = [
  ['v', 'pointer'], ['p', 'point'], ['i', 'intersect'], ['m', 'center'],
  ['l', 'line'], ['s', 'segment'], ['Shift+s', 'segmentLength'], ['r', 'ray'],
  ['n', 'perpendicular'], ['Shift+n', 'parallel'], ['b', 'perpendicularBisector'],
  ['Shift+b', 'angleBisector'], ['t', 'tangent'], ['Shift+p', 'polar'],
  ['g', 'polygon'], ['c', 'circle'], ['Shift+c', 'circleRadius'], ['Alt+c', 'circleThree'],
  ['q', 'conic'], ['e', 'ellipse'], ['h', 'hyperbola'], ['Shift+q', 'parabola'],
  ['a', 'angle'], ['d', 'distance'], ['f', 'reflect'], ['Shift+f', 'foot'],
].map(([keys, tool]) => ({ keys, tool }))

export const defaultShortcuts: readonly Shortcut[] = [
  ['v', 'pointer'], ['p', 'point'], ['Shift+i', 'intersect'], ['Shift+m', 'center'],
  ['Shift+l', 'line'], ['s', 'segment'], ['6', 'segmentLength'], ['Shift+r', 'ray'],
  ['n', 'perpendicular'], ['Shift+n', 'parallel'], ['b', 'perpendicularBisector'],
  ['Shift+b', 'angleBisector'], ['t', 'tangent'], ['Shift+p', 'polar'],
  ['g', 'polygon'], ['Shift+c', 'circle'], ['2', 'circleRadius'], ['3', 'circleThree'],
  ['q', 'conic'], ['e', 'ellipse'], ['Shift+h', 'hyperbola'], ['4', 'parabola'],
  ['a', 'angle'], ['d', 'distance'], ['f', 'reflect'], ['Shift+f', 'foot'],
  ['r', 'command:Restrict'],
].map(([keys, tool]) => ({ keys: `Mod+Alt+${keys}`, tool }))

function parseShortcut(text: string): string | undefined {
  const parts = text.trim().toLowerCase().replace(/ctrl\s*\/\s*⌘/g, 'mod').split('+').map(part => part.trim())
  const key = parts.pop()
  const modifiers = parts.map(part => ['ctrl', 'control', 'meta', 'cmd', 'command', '⌘'].includes(part) ? 'mod' :
    ['option', 'opt', '⌥'].includes(part) ? 'alt' : part)
  if (!key || !/^(?:[a-z0-9]|f[1-9]|f1[0-2])$/.test(key) ||
    modifiers.some(part => !['mod', 'shift', 'alt'].includes(part)) || new Set(modifiers).size !== modifiers.length) return
  return `${modifiers.includes('mod') ? 'Mod+' : ''}${modifiers.includes('alt') ? 'Alt+' : ''}${modifiers.includes('shift') ? 'Shift+' : ''}${key}`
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
    if (keys === 'Mod+k') return 'Search construction tools'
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
  if (!keys) return 'Use a letter, digit, or F1–F12, optionally with Command/Ctrl, Alt/Option, or Shift.'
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

// Construction shortcuts remain available in the program editor, but never consume
// typing or native editing keys in search, properties, sliders, or other fields.
export function isOtherTextInput(target: EventTarget | null): boolean {
  return isTextInput(target) && (target as HTMLElement | null)?.id !== 'equations'
}
