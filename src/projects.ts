/* Coordinates the project library, app sessions, autosaves, and file transfers. */
import type { AppearanceSettings } from './presentation/appearance-defaults'
import type { RecentColors } from './presentation/recent-colors'
import { needsStyleChoice } from './settings/onboarding'
import { getSettings } from './settings/model'
import { loadDemoProjects } from './demo-projects'
import { startApp, type AppSession } from './app'
import { openProjectStorage, emptyWorkspace, type Project, type ProjectStorage } from './project-storage'
import { decodeWorkspace, encodeWorkspace, type WorkspaceState } from './workspace-storage'
import { createProjectsUI } from './ui/projects'
import type { ConfigurationDraft } from './ui/configuration'

export interface ProjectSession {
  (): void
  ready: Promise<boolean>
  browse(): Promise<void>
  currentAppearance(): { name: string; appearance: AppearanceSettings; presetId?: string } | undefined
  colorToolkit(): RecentColors | undefined
  setCurrentAppearance(value: AppearanceSettings, presetId?: string, allObjects?: boolean): boolean
}

export function startProjects(root: HTMLElement): ProjectSession {
  const document = root.ownerDocument
  let store: ProjectStorage | undefined
  let session: AppSession | undefined
  let active: Project | undefined
  let currentFolderId: string | null = null
  let disposed = false
  let lastSave = Promise.resolve()
  let revision = 0
  let latestState: { id: string; state: WorkspaceState } | undefined
  const events = new AbortController()
  const downloads = new Map<string, ReturnType<typeof setTimeout>>()
  const configurationDrafts = new Map<string, ConfigurationDraft>()

  function storage(): ProjectStorage {
    if (!store) throw new Error('Project storage is unavailable. Try reloading.')
    return store
  }

  function save(id: string, state: WorkspaceState, thumbnail: string) {
    latestState = { id, state }
    const currentRevision = ++revision
    ui.setStatus('Saving…')
    try { lastSave = storage().save(id, state, thumbnail) }
    catch (error) { lastSave = Promise.reject(error) }
    void lastSave.then(() => {
      if (!disposed && currentRevision === revision) ui.setStatus('Saved')
    }, () => {
      if (!disposed && currentRevision === revision) ui.setStatus('Save failed — export a backup')
    })
  }

  async function flush() {
    session?.flush()
    await lastSave
    if (disposed) throw new Error('Project browser closed')
  }

  function mount(project: Project, state: WorkspaceState) {
    active = project
    ui.setActive(project)
    session = startApp(root, { initial: state, save: (state, thumbnail) => save(project.id, state, thumbnail),
      configurationDraft: configurationDrafts.get(project.id),
      pending() { revision++; ui.setStatus('Saving…') },
      async createProject(state) {
        await flush()
        const names = new Set((await storage().list()).map(project => project.name))
        const base = `${project.name} inverted`
        let name = base
        for (let i = 2; names.has(name); i++) name = `${base} ${i}`
        const created = await storage().create(name, state, '', project.folderId)
        await open(created.id)
      },
    })
    document.title = project.name
  }

  async function browse(folderId = currentFolderId) {
    if (!store) { ui.show([], active?.id, [], undefined); return }
    try { await flush() } catch { /* Keep Export available after a save failure. */ }
    await refreshBrowser(folderId)
  }

  async function refreshBrowser(folderId: string | null, copiedId?: string) {
    const [projects, folders] = await Promise.all([storage().list(), storage().listFolders()])
    currentFolderId = folders.some(folder => folder.id === folderId) ? folderId : null
    ui.show(projects, active?.id, folders, currentFolderId ?? undefined, copiedId)
  }

  async function open(id: string) {
    if (id === active?.id) { ui.close(); return }
    await flush()
    const project = (await storage().list()).find(project => project.id === id)
    if (!project) throw new Error('Project could not be opened')
    const state = await storage().load(id)
    await storage().activate(id)
    if (disposed) return
    const draft = session?.getConfigurationDraft()
    if (active && draft) configurationDrafts.set(active.id, draft)
    session?.()
    mount(project, state)
    ui.close()
  }

  async function fresh(folderId?: string) {
    await flush()
    const names = new Set((await storage().list()).map(project => project.name))
    let name = 'Untitled'
    for (let index = 2; names.has(name); index++) name = `Untitled ${index}`
    const project = await storage().create(name, emptyWorkspace(getSettings().appearance, getSettings().defaultPresetId), '', folderId)
    await open(project.id)
  }

  const ui = createProjectsUI(root, {
    browse, create: fresh, open,
    async createFolder(name, parentId) {
      await storage().createFolder(name, parentId)
      await browse()
    },
    async renameFolder(id, name) {
      await storage().renameFolder(id, name)
      await browse()
    },
    async removeFolder(id) {
      await storage().removeFolder(id)
      await browse()
    },
    async move(id, folderId) {
      await flush()
      await storage().move(id, folderId)
      if (active?.id === id) active = { ...active, folderId }
      await browse()
    },
    async copy(id) {
      await flush()
      const copy = await storage().copy(id)
      if (ui.isOpen) await refreshBrowser(currentFolderId, copy.id)
    },
    async rename(id, name) {
      await flush()
      await storage().rename(id, name)
      if (active?.id === id) {
        active = (await storage().list()).find(project => project.id === id)!
        ui.setActive(active)
        document.title = active.name
      }
      if (ui.isOpen) await browse()
    },
    async remove(id) {
      await flush()
      if (active?.id === id) {
        const next = (await storage().list()).find(project => project.id !== id) ??
          await storage().create('Untitled', emptyWorkspace(getSettings().appearance, getSettings().defaultPresetId), '', currentFolderId ?? undefined)
        await open(next.id)
      }
      await storage().remove(id)
      configurationDrafts.delete(id)
      await browse()
    },
    async export(id) {
      // Export can still rescue the latest state when the primary save fails.
      try { await flush() } catch { /* The recovery copy below may be newer. */ }
      const project = (await storage().list()).find(project => project.id === id)
      if (!project) throw new Error('Project could not be exported')
      const state = latestState?.id === id ? latestState.state : await storage().load(id)
      const blob = new Blob([encodeWorkspace(state)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${project.name.replace(/[/\\:*?"<>|]/g, '_')}.geometry`
      link.click()
      // Keep the URL alive until the browser has started the download.
      downloads.set(url, setTimeout(() => { URL.revokeObjectURL(url); downloads.delete(url) }, 1000))
    },
    async import(file, folderId) {
      let state: WorkspaceState
      try { state = decodeWorkspace(await file.text()) }
      catch { throw new Error('Invalid geometry file') }
      await flush()
      const project = await storage().create(file.name.replace(/\.(geometry|json)$/i, ''), state, '', folderId)
      await open(project.id)
    },
  })

  function localStorage(): Storage | undefined {
    try { return window.localStorage } catch { return undefined }
  }

  async function initialize() {
    try {
      const opened = await openProjectStorage(window.indexedDB, localStorage())
      if (disposed) { opened.close(); return }
      store = opened
      const previous = (await store.list())[0]
      let demosUnavailable = false
      try { await store.installDemos(() => loadDemoProjects(import.meta.env.BASE_URL, events.signal)) }
      catch { demosUnavailable = true } // A failed download must not block saved projects; retry next startup.
      if (disposed) return
      const projects = await store.list()
      const activeId = await store.activeId()
      const project = projects.find(project => project.id === activeId) ?? previous ?? projects[0] ?? await store.create('Untitled', emptyWorkspace(getSettings().appearance, getSettings().defaultPresetId))
      currentFolderId = project.folderId ?? null
      const state = await store.load(project.id)
      await store.activate(project.id)
      if (disposed) return
      mount(project, state)
      if (demosUnavailable) ui.setStatus('Demos unavailable — reload to retry')
      return needsStyleChoice(localStorage(), !!previous)
    } catch {
      if (disposed) return
      // Keep the editor usable, including legacy recovery, when IndexedDB is blocked.
      store?.close()
      store = undefined
      session = startApp(root)
      ui.setStatus('Project storage unavailable')
      return needsStyleChoice(localStorage(), false)
    }
  }

  root.ownerDocument.addEventListener('visibilitychange', () => {
    if (root.ownerDocument.visibilityState === 'hidden') session?.flush()
  }, { signal: events.signal })
  const ready = initialize().then(first => first ?? false)

  return Object.assign(() => {
    disposed = true
    events.abort()
    session?.()
    ui.dispose()
    for (const [url, timer] of downloads) { clearTimeout(timer); URL.revokeObjectURL(url) }
    // Let the final save finish before closing the database.
    void lastSave.catch(() => {}).then(() => store?.close())
  }, {
    ready, browse,
    currentAppearance() { return session ? { name: active?.name ?? 'Untitled', ...session.getAppearance() } : undefined },
    colorToolkit() { return session?.colorToolkit() },
    setCurrentAppearance(value: AppearanceSettings, presetId?: string, allObjects?: boolean) { return session?.setAppearance(value, presetId, allObjects) ?? false },
  })
}
