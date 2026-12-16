/* Stores project metadata and versioned workspaces separately in IndexedDB. */
import { appearancePresets, type AppearanceSettings } from './presentation/appearance-defaults'
import { decodeWorkspace, encodeWorkspace, type WorkspaceState } from './workspace-storage'

export interface Project {
  id: string
  name: string
  updatedAt: number
  order?: number
  thumbnail: string
  folderId?: string
}

export interface ProjectFolder {
  id: string
  name: string
  parentId?: string
}

export interface DemoProject {
  name: string
  state: WorkspaceState
}

const recoveryKey = 'geometryapp.project-recovery'
const legacyKey = 'geometryapp.workspace'

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result)
    value.onerror = () => reject(value.error)
  })
}

function completed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Project save canceled'))
    transaction.onerror = () => reject(transaction.error)
  })
}

function thumbnail(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value))
}

function project(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false
  const p = value as Project
  return typeof p.id === 'string' && p.id.length > 0 && typeof p.name === 'string' && p.name.trim().length > 0 &&
    typeof p.updatedAt === 'number' && Number.isFinite(new Date(p.updatedAt).getTime()) && thumbnail(p.thumbnail) &&
    (p.folderId === undefined || typeof p.folderId === 'string')
}

function folder(value: unknown): value is ProjectFolder {
  if (!value || typeof value !== 'object') return false
  const f = value as ProjectFolder
  return typeof f.id === 'string' && !!f.id && typeof f.name === 'string' && !!f.name.trim() &&
    (f.parentId === undefined || typeof f.parentId === 'string')
}

function cleanName(name: string) {
  return name.trim().slice(0, 120) || 'Untitled'
}

export function emptyWorkspace(appearance: AppearanceSettings = appearancePresets.Classic, appearancePreset?: string): WorkspaceState {
  return {
    appearance: { ...appearance }, ...(appearancePreset ? { appearancePreset } : {}),
    document: { source: '', named: new Map(), byLine: new Map(), namedSliders: new Map(), lineSliders: new Map(),
      intersections: { pairs: new Map() } },
    attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map(),
  }
}

export async function openProjectStorage(factory: IDBFactory, local?: Storage) {
  const opening = factory.open('geometryapp.projects', 3)
  opening.onupgradeneeded = () => {
    const database = opening.result
    if (!database.objectStoreNames.contains('projects')) {
      database.createObjectStore('projects', { keyPath: 'id' })
      database.createObjectStore('workspaces')
      database.createObjectStore('settings')
    }
    if (!database.objectStoreNames.contains('folders')) database.createObjectStore('folders', { keyPath: 'id' })
    const projects = opening.transaction!.objectStore('projects')
    projects.createIndex('order', 'order', { unique: true })
    const reading = projects.getAll()
    reading.onsuccess = () => {
      // Preserve the old library order once, including projects with matching dates.
      const existing = reading.result.filter(project).sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name))
      existing.forEach((value, index) => projects.put({ ...value, order: existing.length - index }))
    }
  }
  const database = await request(opening)
  database.onversionchange = () => database.close()

  function readRecovery(): { id: string; raw: string; thumbnail: string } | undefined {
    try {
      const value = JSON.parse(local?.getItem(recoveryKey) ?? 'null')
      if (value && typeof value.id === 'string' && typeof value.raw === 'string') {
        return { id: value.id, raw: value.raw, thumbnail: thumbnail(value.thumbnail) ? value.thumbnail : '' }
      }
    } catch { /* Invalid or unavailable recovery data. */ }
    return undefined
  }

  async function setting(key: string): Promise<unknown> {
    return request(database.transaction('settings').objectStore('settings').get(key))
  }

  async function list(): Promise<Project[]> {
    const values: unknown[] = await request(database.transaction('projects').objectStore('projects').getAll())
    return values.filter(project).sort((a, b) => (b.order ?? 0) - (a.order ?? 0))
  }

  async function listFolders(): Promise<ProjectFolder[]> {
    const values: unknown[] = await request(database.transaction('folders').objectStore('folders').getAll())
    return values.filter(folder).sort((a, b) => a.name.localeCompare(b.name))
  }

  // Validate the destination in the write transaction so another tab cannot delete
  // an empty folder between checking it and adding its first item.
  async function inFolder(transaction: IDBTransaction, id: string | undefined, write: () => void) {
    const done = completed(transaction)
    let missing = false
    if (id === undefined) write()
    else {
      const reading = transaction.objectStore('folders').get(id)
      reading.onsuccess = () => {
        if (folder(reading.result)) write()
        else { missing = true; transaction.abort() }
      }
    }
    try { await done }
    catch (error) { if (missing) throw new Error('Folder could not be found'); throw error }
  }

  async function createFolder(name: string, parentId?: string): Promise<ProjectFolder> {
    const value: ProjectFolder = { id: crypto.randomUUID(), name: cleanName(name), parentId }
    const transaction = database.transaction('folders', 'readwrite')
    await inFolder(transaction, parentId, () => { transaction.objectStore('folders').add(value) })
    return value
  }

  async function renameFolder(id: string, name: string) {
    const transaction = database.transaction('folders', 'readwrite')
    const done = completed(transaction)
    const store = transaction.objectStore('folders')
    const reading = store.get(id)
    reading.onsuccess = () => {
      if (!folder(reading.result)) { transaction.abort(); return }
      store.put({ ...reading.result, name: cleanName(name) })
    }
    await done
  }

  async function removeFolder(id: string) {
    const transaction = database.transaction(['folders', 'projects'], 'readwrite')
    const done = completed(transaction)
    const folders = transaction.objectStore('folders')
    const projects = transaction.objectStore('projects')
    let occupied = false
    folders.getAll().onsuccess = event => {
      occupied ||= (event.target as IDBRequest<unknown[]>).result.some(value => folder(value) && value.parentId === id)
      if (!occupied) folders.delete(id)
      else transaction.abort()
    }
    projects.getAll().onsuccess = event => {
      occupied ||= (event.target as IDBRequest<unknown[]>).result.some(value => project(value) && value.folderId === id)
      if (occupied) transaction.abort()
    }
    try { await done }
    catch (error) { if (occupied) throw new Error('Folder must be empty before deleting'); throw error }
  }

  async function load(id: string): Promise<WorkspaceState> {
    const raw: unknown = await request(database.transaction('workspaces').objectStore('workspaces').get(id))
    if (typeof raw !== 'string') throw new Error('Project could not be opened')
    const recovery = readRecovery()
    if (recovery?.id === id) {
      try { return decodeWorkspace(recovery.raw) } catch { /* Prefer the committed document over damaged recovery. */ }
    }
    return decodeWorkspace(raw)
  }

  function addProjects(transaction: IDBTransaction, entries: { project: Project; raw: string }[]) {
    const projects = transaction.objectStore('projects')
    const workspaces = transaction.objectStore('workspaces')
    // Allocate positions inside the same write transaction, including across tabs.
    const reading = projects.index('order').openKeyCursor(null, 'prev')
    reading.onsuccess = () => {
      let order = Number(reading.result?.key ?? 0)
      for (const entry of entries) {
        entry.project.order = ++order
        projects.add(entry.project)
        workspaces.add(entry.raw, entry.project.id)
      }
    }
  }

  async function create(name: string, state = emptyWorkspace(), thumbnail = '', folderId?: string): Promise<Project> {
    const value: Project = { id: crypto.randomUUID(), name: cleanName(name), updatedAt: Date.now(), thumbnail, folderId }
    const raw = encodeWorkspace(state)
    const transaction = database.transaction(['projects', 'workspaces', 'folders'], 'readwrite')
    await inFolder(transaction, folderId, () => addProjects(transaction, [{ project: value, raw }]))
    return value
  }

  // Keep an immediate recovery copy: IndexedDB writes may still be pending at pagehide.
  // The token prevents an older completed write from removing a newer recovery copy.
  function save(id: string, state: WorkspaceState, thumbnail: string): Promise<void> {
    const raw = encodeWorkspace(state)
    const recovery = JSON.stringify({ id, raw, thumbnail })
    try { local?.setItem(recoveryKey, recovery) } catch { /* IndexedDB remains the primary store. */ }
    const transaction = database.transaction(['projects', 'workspaces'], 'readwrite')
    const done = completed(transaction)
    const projects = transaction.objectStore('projects')
    const reading = projects.get(id)
    reading.onsuccess = () => {
      if (!project(reading.result)) { transaction.abort(); return }
      projects.put({ ...reading.result, updatedAt: Date.now(), thumbnail: thumbnail || reading.result.thumbnail })
      transaction.objectStore('workspaces').put(raw, id)
    }
    return done.then(() => {
      try { if (local?.getItem(recoveryKey) === recovery) local.removeItem(recoveryKey) } catch { /* Optional recovery. */ }
    })
  }

  async function rename(id: string, name: string) {
    const transaction = database.transaction('projects', 'readwrite')
    const done = completed(transaction)
    const store = transaction.objectStore('projects')
    const reading = store.get(id)
    reading.onsuccess = () => {
      if (!project(reading.result)) { transaction.abort(); return }
      store.put({ ...reading.result, name: cleanName(name) })
    }
    await done
  }

  async function move(id: string, folderId?: string) {
    const transaction = database.transaction(['projects', 'folders'], 'readwrite')
    await inFolder(transaction, folderId, () => {
      const store = transaction.objectStore('projects')
      const reading = store.get(id)
      reading.onsuccess = () => {
        if (!project(reading.result)) { transaction.abort(); return }
        store.put({ ...reading.result, folderId })
      }
    })
  }

  async function remove(id: string) {
    const transaction = database.transaction(['projects', 'workspaces', 'settings'], 'readwrite')
    const done = completed(transaction)
    transaction.objectStore('projects').delete(id)
    transaction.objectStore('workspaces').delete(id)
    const settings = transaction.objectStore('settings')
    const reading = settings.get('active')
    reading.onsuccess = () => { if (reading.result === id) settings.delete('active') }
    await done
    try {
      const recovery = JSON.parse(local?.getItem(recoveryKey) ?? 'null')
      if (recovery?.id === id) local?.removeItem(recoveryKey)
    } catch { /* Ignore unavailable recovery storage. */ }
  }

  async function activate(id: string) {
    const transaction = database.transaction('settings', 'readwrite')
    const done = completed(transaction)
    transaction.objectStore('settings').put(id, 'active')
    await done
  }

  async function installDemos(load: () => Promise<readonly DemoProject[]>) {
    if (await setting('demos-installed')) return
    const demos = (await load()).map(({ name, state }) => ({
      project: { id: crypto.randomUUID(), name: cleanName(name), updatedAt: Date.now(), thumbnail: '' },
      raw: encodeWorkspace(state),
    }))
    const transaction = database.transaction(['projects', 'workspaces', 'settings'], 'readwrite')
    const done = completed(transaction)
    const settings = transaction.objectStore('settings')
    settings.get('demos-installed').onsuccess = event => {
      // Another tab may have installed them while this tab was loading the files.
      if ((event.target as IDBRequest).result) return
      addProjects(transaction, demos.reverse())
      settings.put(true, 'demos-installed')
    }
    await done
  }

  async function recover() {
    const recovery = readRecovery()
    if (!recovery) return
    const values = await list()
    if (!values.some(value => value.id === recovery.id)) return
    let state: WorkspaceState
    try { state = decodeWorkspace(recovery.raw) } catch { return }
    try { await save(recovery.id, state, recovery.thumbnail) }
    catch { /* Keep the recovery copy readable/exportable when the main store is full. */ }
  }

  async function migrate() {
    if (await setting('migrated')) return
    const values = await list()
    let state: WorkspaceState | undefined
    try {
      const raw = local?.getItem(legacyKey)
      if (raw) state = decodeWorkspace(raw)
    } catch { /* Keep a corrupt legacy save from blocking the project library. */ }
    if (!values.length && state) {
      const value = await create('My project', state)
      await activate(value.id)
    }
    const transaction = database.transaction('settings', 'readwrite')
    const done = completed(transaction)
    transaction.objectStore('settings').put(true, 'migrated')
    await done
    // Retain the old workspace as a fallback; the marker prevents importing it twice.
  }

  try { await recover(); await migrate() } catch (error) { database.close(); throw error }
  return {
    list, load, create, save, rename, remove, activate, move, listFolders, createFolder, renameFolder, removeFolder, installDemos,
    async activeId() { const id = await setting('active'); return typeof id === 'string' ? id : undefined },
    async copy(id: string) {
      const value = (await list()).find(value => value.id === id)
      if (!value) throw new Error('Project could not be copied')
      return create(`${value.name} copy`, await load(id), value.thumbnail, value.folderId)
    },
    close() { database.close() },
  }
}

export type ProjectStorage = Awaited<ReturnType<typeof openProjectStorage>>
