/* Binds native canvas clipboard events and clipboard access from menu commands. */
import type { ClipboardContent } from '../clipboard'

const mime = 'application/x-geometryapp-selection'
const html = (content: ClipboardContent) => `<pre data-geometryapp="${encodeURIComponent(content.data)}">${content.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</pre>`
const fromHtml = (text: string) => {
  try { return decodeURIComponent(text.match(/data-geometryapp="([^"]*)"/)?.[1] ?? '') }
  catch { return '' }
}

export function createCanvasClipboard(canvas: HTMLCanvasElement, callbacks: {
  capture(): (ClipboardContent & { cut(): void }) | undefined
  paste(data: string, text: string): void
  error(message: string): void
  isActive?(): boolean
}) {
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  const doc = canvas.ownerDocument
  let memory: ClipboardContent | undefined
  let disposed = false
  const active = () => doc.activeElement === canvas || !!callbacks.isActive?.()

  function paste(data: string, text: string) {
    if (!disposed) callbacks.paste(data || (memory?.text === text ? memory.data : ''), text)
  }
  for (const type of ['copy', 'cut'] as const) {
    doc.addEventListener(type, event => {
      if (!active() || !event.clipboardData) return
      const content = callbacks.capture()
      if (!content) return
      try {
        event.clipboardData.setData('text/plain', content.text)
        event.clipboardData.setData('text/html', html(content))
        event.clipboardData.setData(mime, content.data)
        memory = content
        event.preventDefault()
        if (type === 'cut') content.cut()
      } catch { callbacks.error('Could not copy the selection.') }
    }, options)
  }
  doc.addEventListener('paste', event => {
    if (!active() || !event.clipboardData) return
    const text = event.clipboardData.getData('text/plain')
    const data = event.clipboardData.getData(mime) || fromHtml(event.clipboardData.getData('text/html'))
    if (!data && !text.trim()) return
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    paste(data, text)
  }, options)
  // Native macOS editing uses Command; also honor the app's Control shortcuts.
  doc.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || !event.ctrlKey || event.metaKey ||
      !active() || !/Mac/.test(globalThis.navigator?.platform ?? '')) return
    const key = event.key.toLowerCase()
    if (!['c', 'x', 'v'].includes(key)) return
    event.preventDefault()
    if (key === 'v') void read()
    else void copy(key === 'x')
  }, options)

  async function copy(cut = false) {
    const content = callbacks.capture()
    if (!content) return
    try {
      const clipboard = globalThis.navigator?.clipboard
      if (clipboard?.write && typeof ClipboardItem !== 'undefined') {
        await clipboard.write([new ClipboardItem({
          'text/plain': new Blob([content.text], { type: 'text/plain' }),
          'text/html': new Blob([html(content)], { type: 'text/html' }),
        })])
      } else if (clipboard?.writeText) await clipboard.writeText(content.text)
      memory = content
      if (!disposed && cut) content.cut()
    } catch { if (!disposed) callbacks.error('Could not copy the selection. Use Ctrl+C or ⌘C.') }
  }

  async function read() {
    try {
      const clipboard = globalThis.navigator?.clipboard
      if (clipboard?.read) {
        const items = await clipboard.read()
        let text = '', data = ''
        for (const item of items) {
          if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text()
          if (item.types.includes('text/html')) data = fromHtml(await (await item.getType('text/html')).text())
        }
        paste(data, text)
      } else if (clipboard?.readText) paste('', await clipboard.readText())
      else if (memory) paste(memory.data, memory.text)
      else callbacks.error('Use Ctrl+V or ⌘V to paste.')
    } catch { if (!disposed) callbacks.error('Use Ctrl+V or ⌘V to paste.') }
  }
  return { copy, paste: read, dispose() { disposed = true; lifetime.abort() } }
}
