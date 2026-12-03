/* Resolve portable shortcut labels using browser platform hints. */
interface PlatformInfo { userAgentData?: { platform?: string }; platform?: string; userAgent?: string }

export function usesCommandModifier(info: PlatformInfo = globalThis.navigator ?? {}): boolean {
  const platform = info.userAgentData?.platform || info.platform || info.userAgent || ''
  return /mac|iphone|ipad|ipod/i.test(platform)
}

export function shortcutModifier(): string { return usesCommandModifier() ? '⌘' : 'Ctrl' }
export function shortcutAltModifier(): string { return usesCommandModifier() ? 'Option' : 'Alt' }
export function formatShortcut(keys: string): string {
  return keys.replace('Mod+', `${shortcutModifier()}+`).replace('Alt+', `${shortcutAltModifier()}+`)
}
export function ariaShortcut(keys: string): string { return keys.replace('Mod+', usesCommandModifier() ? 'Meta+' : 'Control+') }
