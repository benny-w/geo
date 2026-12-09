/* Shared keyboard focus navigation for visible, enabled menu choices. */
export function navigateMenu(event: KeyboardEvent, items: readonly HTMLButtonElement[], current: Element | null) {
  const choices = items.filter(item => !item.hidden && !item.disabled)
  const index = choices.indexOf(current as HTMLButtonElement)
  if (index < 0) return
  let next: number
  if (event.key === 'ArrowDown') next = (index + 1) % choices.length
  else if (event.key === 'ArrowUp') next = (index + choices.length - 1) % choices.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = choices.length - 1
  else return
  event.preventDefault()
  choices[next].focus()
}
