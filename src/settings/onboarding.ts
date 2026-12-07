/* First-visit style choice is separate from preference resets and imports. */
import { settingsStorageKey } from './model'
const key = 'geometry-style-chosen-v1'
export function needsStyleChoice(storage: Pick<Storage, 'getItem'> | undefined, hasProjects: boolean): boolean {
  if (hasProjects) return false
  try { return !storage?.getItem(key) && !storage?.getItem(settingsStorageKey) }
  catch { return true }
}
export function rememberStyleChoice(storage: Pick<Storage, 'setItem'> | undefined): void {
  try { storage?.setItem(key, '1') } catch { /* Blocked storage still permits this session. */ }
}
