/* Rebuild named select options using the control's own document. */
export function setSelectOptions(select: HTMLSelectElement, entries: readonly { id: string; name: string; disabled?: boolean }[], selected: string) {
  select.replaceChildren(...entries.map(entry => {
    const option = select.ownerDocument.createElement('option')
    option.value = entry.id
    option.textContent = entry.name
    option.disabled = entry.disabled ?? false
    return option
  }))
  select.value = selected
}
