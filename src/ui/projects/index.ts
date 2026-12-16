/* Presents the local project library; persistence and app switching stay outside UI. */
import type { Project, ProjectFolder } from '../../project-storage'
import { createActionDialog } from '../action-dialog'

interface ProjectActions {
  browse(folderId?: string | null): Promise<void>
  create(folderId?: string): Promise<void>
  createFolder(name: string, parentId?: string): Promise<void>
  renameFolder(id: string, name: string): Promise<void>
  removeFolder(id: string): Promise<void>
  move(id: string, folderId?: string): Promise<void>
  open(id: string): Promise<void>
  copy(id: string): Promise<void>
  rename(id: string, name: string): Promise<void>
  remove(id: string): Promise<void>
  export(id: string): Promise<void>
  import(file: File, folderId?: string): Promise<void>
}

export function createProjectsUI(root: HTMLElement, actions: ProjectActions) {
  const document = root.ownerDocument
  const dialog = root.querySelector<HTMLDialogElement>('.projects-dialog')!
  const grid = root.querySelector<HTMLElement>('.projects-grid')!
  const search = root.querySelector<HTMLInputElement>('.projects-search')!
  const empty = root.querySelector<HTMLElement>('.projects-empty')!
  const name = root.querySelector<HTMLInputElement>('.project-name')!
  const status = root.querySelector<HTMLOutputElement>('.project-save-status')!
  const error = root.querySelector<HTMLElement>('.projects-error')!
  const file = root.querySelector<HTMLInputElement>('.projects-file')!
  const opener = root.querySelector<HTMLButtonElement>('.projects-open')!
  const breadcrumbs = root.querySelector<HTMLElement>('.projects-path')!
  const moveDialog = root.querySelector<HTMLDialogElement>('.projects-move-dialog')!
  const moveName = root.querySelector<HTMLElement>('.projects-move-name')!
  const moveFolder = root.querySelector<HTMLSelectElement>('.projects-move-folder')!
  const actionDialog = createActionDialog(root)
  const events = new AbortController()
  let cardEvents = new AbortController()
  let active: Project | undefined
  let busy = false
  let disposed = false
  let folderId: string | undefined
  let moving: Project | undefined
  let moveOpener: HTMLButtonElement | undefined
  let projects: Project[] = []
  let folders: ProjectFolder[] = []
  let activeId: string | undefined

  function sizeName() {
    name.size = Math.max(18, name.value.length + 2)
    name.dataset.tooltip = name.value
  }

  function closeMove(restoreFocus = false) {
    moveDialog.close()
    if (restoreFocus) moveOpener?.focus()
    moving = undefined
    moveOpener = undefined
  }

  // Preserve native name editing and library navigation; toolbar buttons allow document undo.
  for (const element of [dialog, root.querySelector<HTMLElement>('.project-bar')!]) {
    element.addEventListener('keydown', event => {
      const key = event.key.toLowerCase()
      const history = (event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && (key === 'z' || key === 'y')
      if (element === dialog || event.target === name || !history) event.stopPropagation()
    }, { signal: events.signal })
  }

  async function run(action: () => Promise<void>) {
    if (busy || disposed) return
    busy = true
    dialog.setAttribute('aria-busy', 'true')
    error.hidden = true
    try { await action() }
    catch (reason) {
      if (disposed) return
      error.textContent = reason instanceof Error ? reason.message : 'Project operation failed'
      error.hidden = false
      status.textContent = error.textContent
      if (!dialog.open) dialog.showModal()
    } finally { busy = false; if (!disposed) dialog.removeAttribute('aria-busy') }
  }

  function click(selector: string, action: () => void) {
    root.querySelector(selector)!.addEventListener('click', action, { signal: events.signal })
  }

  click('.projects-open', () => { void run(() => actions.browse()) })
  click('.projects-new', () => { void run(() => actions.create(folderId)) })
  click('.projects-new-folder', async () => {
    if (busy || disposed) return
    const parentId = folderId
    const value = await actionDialog.request({ title: 'New folder', action: 'Create',
      input: { label: 'Folder name', value: 'Untitled folder', requiredMessage: 'Enter a folder name.', maxLength: 120 },
    }, root.querySelector<HTMLButtonElement>('.projects-new-folder')!)
    if (value !== undefined) void run(() => actions.createFolder(value, parentId))
  })
  click('.projects-close', () => { closeMove(); actionDialog.close(false); dialog.close(); opener.focus() })
  click('.projects-move-close', () => closeMove(true))
  moveDialog.addEventListener('cancel', event => { event.preventDefault(); closeMove(true) }, { signal: events.signal })
  moveDialog.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); event.stopPropagation(); closeMove(true) }
  }, { signal: events.signal })
  dialog.addEventListener('cancel', event => {
    event.preventDefault(); closeMove(); actionDialog.close(false); dialog.close(); opener.focus()
  }, { signal: events.signal })
  dialog.addEventListener('close', () => { closeMove(); actionDialog.close(false) }, { signal: events.signal })
  root.querySelector('.projects-move-form')!.addEventListener('submit', event => {
    event.preventDefault()
    if (!moving || busy) return
    const project = moving
    const destination = moveFolder.value || undefined
    closeMove(true)
    if (destination !== project.folderId) void run(() => actions.move(project.id, destination))
  }, { signal: events.signal })
  click('.projects-import', () => file.click())
  file.addEventListener('change', () => {
    const selected = file.files?.[0]
    file.value = ''
    if (selected) void run(() => actions.import(selected, folderId))
  }, { signal: events.signal })
  name.addEventListener('change', () => {
    if (active) {
      const id = active.id
      void run(async () => {
        try { await actions.rename(id, name.value) }
        finally { if (active) { name.value = active.name; sizeName() } }
      })
    }
  }, { signal: events.signal })
  name.addEventListener('input', sizeName, { signal: events.signal })
  search.addEventListener('input', () => render(), { signal: events.signal })
  name.addEventListener('keydown', event => {
    if (event.key === 'Enter') name.blur()
    if (event.key === 'Escape' && active) { name.value = active.name; sizeName(); name.blur() }
  }, { signal: events.signal })

  function button(label: string, action: () => Promise<void>, confirmation?: { title: string; message: string }) {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = label
    const signal = cardEvents.signal
    element.addEventListener('click', async () => {
      if (busy || disposed || signal.aborted) return
      if (confirmation && !await actionDialog.confirm({ ...confirmation, action: label }, element)) return
      if (!signal.aborted) void run(action)
    }, { signal })
    return element
  }

  function renameButton(label: string, action: (trigger: HTMLButtonElement) => void) {
    const element = document.createElement('button')
    element.type = 'button'
    element.className = 'project-rename ui-icon-button'
    element.setAttribute('aria-label', label)
    element.dataset.tooltip = label
    element.addEventListener('click', () => { if (!busy && !disposed) action(element) }, { signal: cardEvents.signal })
    return element
  }

  function editName(heading: HTMLElement, title: HTMLElement, open: HTMLButtonElement,
    trigger: HTMLButtonElement, value: string, rename: (value: string) => Promise<void>) {
    const input = document.createElement('input')
    input.className = 'project-card-name-input'
    input.value = value
    input.maxLength = 120
    input.setAttribute('aria-label', trigger.getAttribute('aria-label')!)
    open.disabled = true
    title.style.visibility = 'hidden'
    trigger.hidden = true
    heading.append(input)
    const bounds = title.getBoundingClientRect()
    input.style.top = `${bounds.top - heading.getBoundingClientRect().top + bounds.height / 2}px`
    let finished = false
    function finish(save: boolean, focus: boolean) {
      if (finished) return
      finished = true
      const next = input.value.trim()
      input.remove()
      open.disabled = false
      title.style.visibility = ''
      trigger.hidden = false
      if (focus) trigger.focus()
      if (save && next && next !== value) void run(() => rename(next))
    }
    input.addEventListener('blur', () => finish(true, false), { signal: cardEvents.signal })
    input.addEventListener('keydown', event => {
      if (event.isComposing || !['Enter', 'Escape'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      finish(event.key === 'Enter', true)
    }, { signal: cardEvents.signal })
    input.focus()
    input.select()
  }

  function folderCard(folder: ProjectFolder) {
    const card = document.createElement('article')
    card.className = 'project-card project-folder'
    const open = button(folder.name, () => actions.browse(folder.id))
    open.className = 'project-card-open'
    open.setAttribute('aria-label', `Open folder ${folder.name}`)
    const icon = document.createElement('span')
    icon.className = 'project-folder-icon'
    icon.setAttribute('aria-hidden', 'true')
    const title = document.createElement('span')
    title.className = 'project-card-name'
    title.textContent = folder.name
    open.replaceChildren(icon, title)
    const heading = document.createElement('div')
    heading.className = 'project-card-heading'
    heading.append(open, renameButton(`Rename folder ${folder.name}`, trigger =>
      editName(heading, title, open, trigger, folder.name, value => actions.renameFolder(folder.id, value))))
    const controls = document.createElement('div')
    controls.className = 'project-card-actions'
    controls.append(
      button('Delete', () => actions.removeFolder(folder.id), { title: 'Delete folder', message: `Delete folder “${folder.name}”?` }),
    )
    card.append(heading, controls)
    return card
  }

  function moveControl(project: Project, folders: { id: string; path: string }[]) {
    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.textContent = 'Move'
    trigger.setAttribute('aria-label', `Move ${project.name} to folder`)
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.addEventListener('click', () => {
      if (busy || disposed) return
      moving = project
      moveOpener = trigger
      moveName.textContent = project.name
      moveFolder.replaceChildren(...[{ id: '', path: 'Projects' }, ...folders].map(folder => {
        const option = document.createElement('option')
        option.value = folder.id
        option.textContent = folder.path
        return option
      }))
      moveFolder.value = project.folderId ?? ''
      moveDialog.showModal()
      moveFolder.focus()
    }, { signal: cardEvents.signal })
    return trigger
  }

  function folderTrail(folders: ProjectFolder[], id?: string): ProjectFolder[] {
    const trail: ProjectFolder[] = []
    const seen = new Set<string>()
    let current = folders.find(folder => folder.id === id)
    while (current && !seen.has(current.id)) {
      trail.unshift(current)
      seen.add(current.id)
      current = folders.find(folder => folder.id === current!.parentId)
    }
    return trail
  }

  function projectCard(project: Project, activeId: string | undefined, destinations: { id: string; path: string }[]) {
    const card = document.createElement('article')
    card.className = 'project-card'
    card.classList.toggle('is-active', project.id === activeId)
    const open = button(project.name, () => actions.open(project.id))
    open.className = 'project-card-open'
    open.setAttribute('aria-label', `Open ${project.name}`)
    if (project.id === activeId) open.setAttribute('aria-current', 'true')
    const preview = document.createElement('div')
    preview.className = 'project-preview'
    if (project.thumbnail) {
      const image = document.createElement('img')
      image.src = project.thumbnail
      image.alt = ''
      image.loading = 'lazy'
      preview.append(image)
    }
    const title = document.createElement('span')
    title.className = 'project-card-name'
    title.textContent = project.name
    title.dataset.tooltip = project.name
    open.replaceChildren(preview, title)
    if (search.value.trim()) {
      const path = document.createElement('span')
      path.className = 'project-card-path'
      path.textContent = ['Projects', ...folderTrail(folders, project.folderId).map(folder => folder.name)].join(' / ')
      open.append(path)
    }
    const heading = document.createElement('div')
    heading.className = 'project-card-heading'
    heading.append(open, renameButton(`Rename ${project.name}`, trigger =>
      editName(heading, title, open, trigger, project.name, value => actions.rename(project.id, value))))
    const date = document.createElement('time')
    date.dateTime = new Date(project.updatedAt).toISOString()
    date.textContent = new Date(project.updatedAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
    const controls = document.createElement('div')
    controls.className = 'project-card-actions'
    controls.append(
      button('Copy', () => actions.copy(project.id)),
      button('Export', () => actions.export(project.id)),
      button('Delete', () => actions.remove(project.id), { title: 'Delete project', message: `Delete “${project.name}”?` }),
    )
    if (destinations.length) controls.append(moveControl(project, destinations))
    card.append(heading, date, controls)
    return card
  }

  function render(copiedId?: string) {
    if (disposed) return
    closeMove()
    actionDialog.close(false)
    const restoreFocus = grid.contains(document.activeElement)
    cardEvents.abort()
    cardEvents = new AbortController()
    const trail = folderTrail(folders, folderId)
    breadcrumbs.replaceChildren(button('Projects', () => actions.browse(null)), ...trail.map(folder => {
      const link = button(folder.name, () => actions.browse(folder.id))
      if (folder.id === folderId) link.setAttribute('aria-current', 'page')
      return link
    }))
    const destinations = folders.map(folder => ({ id: folder.id,
      path: folderTrail(folders, folder.id).map(folder => folder.name).join(' / ') }))
      .sort((a, b) => a.path.localeCompare(b.path))
    const fragment = document.createDocumentFragment()
    const query = search.value.trim().toLocaleLowerCase()
    const matches = projects.filter(project => query
      ? project.name.toLocaleLowerCase().includes(query) : project.folderId === folderId)
    if (!query) {
      for (const folder of folders.filter(folder => folder.parentId === folderId)) fragment.append(folderCard(folder))
    }
    let copiedCard: HTMLElement | undefined
    for (const project of matches) {
      const card = projectCard(project, activeId, destinations)
      fragment.append(card)
      if (project.id === copiedId) copiedCard = card
    }
    grid.replaceChildren(fragment)
    empty.hidden = !query || matches.length > 0
    if (dialog.open) {
      if (copiedCard) copiedCard.querySelector<HTMLButtonElement>('.project-card-open')?.focus()
      else if (restoreFocus) search.focus()
    }
  }

  return {
    get isOpen() { return dialog.open },
    setActive(project: Project) { if (!disposed) { active = project; name.value = project.name; name.disabled = false; sizeName() } },
    setStatus(text: string) { if (!disposed) status.textContent = text },
    show(nextProjects: Project[], nextActiveId?: string, nextFolders: ProjectFolder[] = [], currentFolderId?: string, copiedId?: string) {
      if (disposed) return
      if (!dialog.open || currentFolderId !== folderId) search.value = ''
      const copy = nextProjects.find(project => project.id === copiedId)
      projects = copy ? [copy, ...nextProjects.filter(project => project.id !== copiedId)] : nextProjects
      folders = nextFolders
      activeId = nextActiveId
      folderId = currentFolderId
      render(copiedId)
      if (!dialog.open) dialog.showModal()
    },
    close() { if (!disposed) { closeMove(); actionDialog.close(false); dialog.close() } },
    dispose() { disposed = true; events.abort(); cardEvents.abort(); actionDialog.dispose(); closeMove(); dialog.close() },
  }
}
