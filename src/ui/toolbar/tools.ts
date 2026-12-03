/* Default toolbar entries; editable layouts live in settings/toolbar. */
import { constructionTools, type ToolMode } from '../../construction-tools'
import { defaultToolbar } from '../../settings/toolbar'
export type { ToolMode } from '../../construction-tools'

export const toolPanels = defaultToolbar().map(section => section.buttons.map(id => {
  const mode = id as ToolMode
  return { mode, ...constructionTools[mode] }
}))
