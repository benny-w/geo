/* Default toolbar entries; editable layouts live in settings/toolbar. */
import { defaultToolbar, toolbarButton } from '../../settings/toolbar'
export type { ToolMode } from '../../construction-tools'

export const toolPanels = defaultToolbar().map(section => section.buttons.map(id => ({ ...toolbarButton(id)!, mode: id })))
