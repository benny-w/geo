/*
 * Starts the browser app and registers hot reload cleanup.
 * Loads preferences and starts projects, settings, and shared tooltips with hot reload cleanup.
 */
import './style.css'
import './ui/renaming/renaming.css'
import 'katex/dist/katex.min.css'
import './ui/comments/comments.css'
import { rememberStyleChoice } from './settings/onboarding'
import { getSettings, loadSettings } from './settings/model'
import { createSettingsUI } from './ui/settings'
import { bindActionTooltips } from './ui/action-tooltips'
import { bindTooltips } from './ui/tooltip'
import { bindMovablePanel } from './ui/panel-layout'
import { startProjects } from './projects'

try { loadSettings(window.localStorage) } catch { /* Use defaults when storage is unavailable. */ }
const root = document.querySelector<HTMLDivElement>('#app')!
const toolbarLayout = bindMovablePanel(root.querySelector<HTMLElement>('.toolbar-frame')!, 'toolbar', 'top')
const editorLayout = bindMovablePanel(root.querySelector<HTMLElement>('.equation-panel')!, 'editor', 'left')
const dispose = startProjects(root)
const settings = createSettingsUI(root, { current: dispose.currentAppearance, apply: dispose.setCurrentAppearance, colorToolkit: dispose.colorToolkit })
const actionTooltips = bindActionTooltips(root)
const tooltips = bindTooltips(root)
let disposed = false
void dispose.ready.then(firstVisit => {
  if (disposed || !firstVisit) return
  settings.welcome(() => {
    const preferences = getSettings()
    dispose.setCurrentAppearance(preferences.appearance, preferences.defaultPresetId)
    try { rememberStyleChoice(window.localStorage) } catch { /* Storage may be blocked. */ }
    void dispose.browse()
  })
})
import.meta.hot?.dispose(() => {
  disposed = true
  toolbarLayout.dispose()
  editorLayout.dispose()
  actionTooltips.dispose()
  tooltips.dispose()
  settings.dispose()
  dispose()
})
