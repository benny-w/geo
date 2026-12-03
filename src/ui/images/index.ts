/* Imports uploaded, pasted, and dropped images; owns events and reader cleanup. */
import { imageFileTypes, maxImageBytes } from '../../document/images'
import type { Point } from '../../geometry/types'
import type { ScreenPoint } from '../../canvas/view'

export function bindImageImport(root: HTMLElement, canvas: HTMLCanvasElement, insert: (source: string, name: string, width: number, height: number, position?: Point) => void, dropPosition?: (client: ScreenPoint) => Point) {
  const button = root.querySelector<HTMLButtonElement>('.image-insert')
  const input = root.querySelector<HTMLInputElement>('.image-file')
  const status = root.querySelector<HTMLOutputElement>('.image-status')
  const events = new AbortController()
  const readers = new Set<FileReader>()
  const loading = new Set<HTMLImageElement>()
  let disposed = false
  function error(message: string) { if (status) status.textContent = message }
  function load(file: File, position?: Point) {
    if (!imageFileTypes.includes(file.type)) { error('Choose a PNG, JPEG, WebP, GIF, AVIF, or BMP image.'); return }
    if (file.size > maxImageBytes) { error('Images must be 5 MB or smaller.'); return }
    error('')
    const reader = new FileReader()
    readers.add(reader)
    reader.onerror = () => { readers.delete(reader); error('Could not read the image.') }
    reader.onload = () => {
      readers.delete(reader)
      if (disposed || typeof reader.result !== 'string') return
      const source = reader.result, image = canvas.ownerDocument.createElement('img')
      loading.add(image)
      image.onerror = () => { loading.delete(image); error('Could not load the image.') }
      image.onload = () => {
        loading.delete(image)
        if (!disposed && image.naturalWidth && image.naturalHeight) insert(source, file.name || 'Image', image.naturalWidth, image.naturalHeight, position)
      }
      image.src = source
    }
    reader.readAsDataURL(file)
  }
  button?.addEventListener('click', () => input?.click(), { signal: events.signal })
  input?.addEventListener('change', () => {
    const file = input.files?.[0]
    input.value = ''
    if (file) load(file)
  }, { signal: events.signal })
  canvas.ownerDocument.addEventListener('paste', event => {
    if (event.defaultPrevented || canvas.ownerDocument.activeElement !== canvas) return
    const file = [...event.clipboardData?.files ?? []].find(file => file.type.startsWith('image/'))
    if (file) { event.preventDefault(); load(file) }
  }, { signal: events.signal })
  canvas.addEventListener('dragover', event => {
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }, { signal: events.signal })
  canvas.addEventListener('drop', event => {
    const file = event.dataTransfer?.files[0]
    if (!file) return
    event.preventDefault()
    const position = dropPosition?.({ x: event.clientX, y: event.clientY })
    load(file, position)
  }, { signal: events.signal })
  return { dispose() {
    disposed = true
    events.abort()
    for (const reader of readers) { reader.onload = reader.onerror = null; reader.abort() }
    for (const image of loading) image.onload = image.onerror = null
    readers.clear(); loading.clear()
  } }
}
