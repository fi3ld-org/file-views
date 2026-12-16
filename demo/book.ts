import { useState, useSyncExternalStore } from 'react'
import { FileViews } from '@fi3ld-org/file-views'
import type { Project } from './repository.js'

export async function request<T>(path: string, value?: unknown, signal?: AbortSignal): Promise<T> {
  const options: RequestInit = value === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  }
  if (signal) options.signal = signal
  const response = await fetch('/api/' + path, options)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'The editor could not reach Git.')
  return data
}

const defaults = { A: 'docs/notes.md', B: 'docs/notes.md', C: 'docs/setup.md', D: 'src/format.ts' }

function session(project: Project, previous?: FileViews) {
  const model = new FileViews(project.files)
  for (const [id, file] of Object.entries(defaults)) {
    const old = previous?.view(id)
    model.open(id, old?.fileId ?? file)
    if (old) {
      const size = model.file(old.fileId).text.length
      model.position(id, {
        anchor: Math.min(old.anchor, size), head: Math.min(old.head, size),
        scrollLeft: old.scrollLeft, scrollTop: old.scrollTop,
      })
    }
  }
  if (!previous) {
    const text = model.file(defaults.B).text
    const start = text.indexOf('## Before publishing')
    if (start >= 0) {
      const row = text.slice(0, start).split('\n').length - 1
      model.position('B', { anchor: start, head: start, scrollTop: row * 24 })
    }
  }
  return { model, branch: project.branch, base: project.base, history: project.history.map(({ oid, subject }) => ({ oid, subject })) }
}

export function useBook(initial: Project) {
  const [book, setBook] = useState(() => session(initial))
  const { model, branch, base } = book
  useSyncExternalStore(model.subscribe, model.version)

  async function switchBranch(name: string) {
    const next = await request<Project>('project?branch=' + encodeURIComponent(name))
    if (model.dirty || model.saving) throw new Error('Commit your changes before switching branches.')
    setBook(session(next, model))
  }

  async function createBranch(name: string) {
    await request('branch', { name, branch, base })
    // The branch starts at the same revision. Keep edits and every reading position.
    setBook(current => ({ ...current, branch: name }))
  }

  async function commit(message: string) {
    const result = await model.save(files =>
      request<{ base: string; subject: string }>('commit', { branch, base, files, message }))
    if (result) {
      const entry = { oid: result.base, subject: result.subject }
      setBook(current => ({ ...current, base: entry.oid, history: [entry, ...current.history].slice(0, 50) }))
    }
    return result?.base
  }
  return { ...book, commit, switchBranch, createBranch }
}
