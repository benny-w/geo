/* Loads the bundled, independently editable starter projects through workspace validation. */
import type { DemoProject } from './project-storage'
import { decodeWorkspace } from './workspace-storage'

const names = ['2026 IMO P2', '2010 ISL G7', '2025 ISL G8'] as const

export async function loadDemoProjects(base: string, signal?: AbortSignal): Promise<DemoProject[]> {
  return Promise.all(names.map(async name => {
    const response = await fetch(`${base}demos/${encodeURIComponent(name)}.geometry`, { signal })
    if (!response.ok) throw new Error('Demo projects could not be loaded')
    return { name, state: decodeWorkspace(await response.text()) }
  }))
}
