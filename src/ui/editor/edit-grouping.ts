/* Groups adjacent typing/deletion events, with explicit boundaries for other edits. */
import { changedRange } from '../../document/input-history'

export interface TextInput {
  source: string
  inputType: string
  start: number
  end: number
}

export function createEditGrouping() {
  let previous: { group: object; inputType: string; caret: number; time: number } | undefined

  function reset() { previous = undefined }

  return {
    reset,
    selectionChanged(start: number, end: number) {
      if (previous && (start !== previous.caret || end !== previous.caret)) reset()
    },
    record(input: TextInput | undefined, source: string, caret: number, time = Date.now()): object | undefined {
      if (!input) { reset(); return }
      const range = changedRange(input.source, source)
      const removed = input.source.slice(range.start, range.end)
      const inserted = source.slice(range.start, range.end + source.length - input.source.length)
      const typing = input.inputType === 'insertText' && !removed && !!inserted
      const deleting = (input.inputType === 'deleteContentBackward' || input.inputType === 'deleteContentForward') && !!removed && !inserted
      if (input.start !== input.end || !(typing || deleting) || /[\r\n]/.test(removed + inserted)) {
        reset()
        return
      }
      const group = previous && previous.inputType === input.inputType && previous.caret === input.start &&
        time >= previous.time && time - previous.time < 500 ? previous.group : {}
      previous = { group, inputType: input.inputType, caret, time }
      return group
    },
  }
}
