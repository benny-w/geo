/* Creates theme-colored Move icons alongside the existing image-based tools. */
import type { ToolbarButton } from '../settings/toolbar'

export function createToolIcon(doc: Document, tool: ToolbarButton): HTMLElement {
  if (tool.id === 'pointer') {
    const icon = doc.createElement('i')
    icon.className = 'tool-icon-monochrome'
    icon.setAttribute('aria-hidden', 'true')
    // Masks resolve CSS URLs against the bundled stylesheet, so anchor to the page.
    icon.style.setProperty('--tool-icon', `url("${new URL(tool.icon, doc.baseURI).href}")`)
    return icon
  }
  const icon = doc.createElement('img')
  icon.src = tool.icon; icon.alt = ''; icon.draggable = false
  return icon
}
