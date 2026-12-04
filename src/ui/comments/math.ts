/* Renders note text and delimited TeX without interpreting user text as HTML. */
import katex from 'katex'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

export function commentMarkup(text: string): string {
  let result = '', plain = '', index = 0
  const flush = () => { result += escapeHtml(plain); plain = '' }
  while (index < text.length) {
    if (text.startsWith('\\$', index)) { plain += '$'; index += 2; continue }
    const open = ['$$', '\\[', '\\(', '$'].find(delimiter => text.startsWith(delimiter, index))
    if (!open) { plain += text[index++]; continue }
    const close = open === '\\[' ? '\\]' : open === '\\(' ? '\\)' : open
    let end = index + open.length
    while ((end = text.indexOf(close, end)) !== -1) {
      let slashes = 0
      for (let previous = end - 1; previous >= 0 && text[previous] === '\\'; previous--) slashes++
      if (slashes % 2 === 0) break
      end += close.length
    }
    if (end === -1) { plain += text[index++]; continue }
    flush()
    try {
      result += katex.renderToString(text.slice(index + open.length, end), {
        displayMode: open === '$$' || open === '\\[', throwOnError: false,
        trust: false, strict: 'ignore', maxExpand: 1000, maxSize: 20,
      })
    } catch {
      result += escapeHtml(text.slice(index, end + close.length))
    }
    index = end + close.length
  }
  flush()
  return result
}
