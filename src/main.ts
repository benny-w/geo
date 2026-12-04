/*
 * Starts the browser app and registers hot reload cleanup.
 * Loads preferences and starts projects, settings, and shared tooltips with hot reload cleanup.
 */
import './style.css'
import 'katex/dist/katex.min.css'
import './ui/comments/comments.css'
import { loadSettings } from './settings/model'
import { createSettingsUI } from './ui/settings'
import { bindTooltips } from './ui/tooltip'
import { startProjects } from './projects'

try { loadSettings(window.localStorage) } catch { /* Use defaults when storage is unavailable. */ }
const root = document.querySelector<HTMLDivElement>('#app')!
const dispose = startProjects(root)
const settings = createSettingsUI(root, { current: dispose.currentAppearance, apply: dispose.setCurrentAppearance, colorToolkit: dispose.colorToolkit })
const tooltips = bindTooltips(root)
import.meta.hot?.dispose(() => { tooltips.dispose(); settings.dispose(); dispose() })
