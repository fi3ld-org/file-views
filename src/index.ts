import { mapSelection, offset, textChange, type Edit, type Selection } from './text.js'
export { mapSelection, textChange, type Edit, type Selection } from './text.js'

export type TextFile = Readonly<{ id: string; text: string }>
export type FileState = TextFile & Readonly<{ dirty: boolean }>
export type Position = Selection & Readonly<{ scrollTop: number; scrollLeft: number }>
export type ViewState = Position & Readonly<{ id: string; fileId: string }>

type Session = { current: string; positions: Map<string, ViewState> }
type Document = { saved: string; state: FileState }
type Listener = () => void

function identifier(id: string) {
  if (typeof id !== 'string' || !id.trim()) throw new TypeError('An ID must be a nonblank string.')
}

function read<T>(items: Map<string, T>, id: string) {
  const value = items.get(id)
  if (!value) throw new RangeError(`Unknown ID: ${id}`)
  return value
}

function scroll(value: number) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Invalid scroll position.')
  return value
}

function update(view: ViewState, patch: Partial<Position>, size: number): ViewState {
  const { anchor, head, scrollTop, scrollLeft } = { ...view, ...patch }
  if (anchor === view.anchor && head === view.head &&
      scrollTop === view.scrollTop && scrollLeft === view.scrollLeft) return view
  return Object.freeze({
    id: view.id, fileId: view.fileId,
    anchor: offset(anchor, size), head: offset(head, size),
    scrollTop: scroll(scrollTop), scrollLeft: scroll(scrollLeft),
  })
}

/** One in-memory collection per editor session. No DOM, framework or storage dependency. */
export class FileViews {
  readonly #files = new Map<string, Document>()
  readonly #views = new Map<string, Session>()
  readonly #listeners = new Set<Listener>()
  #saving = false
  #version = 0

  constructor(files: readonly TextFile[] = []) {
    for (const { id, text } of files) this.add(id, text)
  }

  get saving() { return this.#saving }
  get dirty() {
    for (const file of this.#files.values()) if (file.state.dirty) return true
    return false
  }

  /** Stable functions for useSyncExternalStore or a plain subscription. */
  readonly version = () => this.#version
  readonly subscribe = (notify: Listener) => {
    this.#listeners.add(notify)
    return () => { this.#listeners.delete(notify) }
  }

  #emit() {
    this.#version++
    for (const notify of [...this.#listeners]) notify()
  }

  add(id: string, text: string) {
    identifier(id)
    if (typeof text !== 'string') throw new TypeError('Expected plain text.')
    if (this.#files.has(id)) throw new Error('Duplicate file ID.')
    this.#files.set(id, { saved: text, state: Object.freeze({ id, text, dirty: false }) })
    this.#emit()
  }

  file(id: string): FileState {
    return read(this.#files, id).state
  }

  view(id: string): ViewState {
    const session = read(this.#views, id)
    return read(session.positions, session.current)
  }

  /** Returning to a file in the same view restores that view's own reading position. */
  open(viewId: string, fileId: string): ViewState {
    this.openMany([{ viewId, fileId }])
    return this.view(viewId)
  }

  /** Validate a group of destinations before switching any view. Notify once. */
  openMany(destinations: readonly { viewId: string; fileId: string }[]) {
    const targets = new Map<string, string>()
    for (const { viewId, fileId } of destinations) {
      identifier(viewId)
      this.file(fileId)
      if (targets.has(viewId)) throw new Error('Duplicate view ID.')
      targets.set(viewId, fileId)
    }
    let changed = false
    for (const [viewId, fileId] of targets) {
      const previous = this.#views.get(viewId)
      if (previous?.current === fileId) continue
      const positions = previous?.positions ?? new Map<string, ViewState>()
      if (!positions.has(fileId)) {
        positions.set(fileId, Object.freeze({
          id: viewId, fileId, anchor: 0, head: 0, scrollLeft: 0, scrollTop: 0,
        }))
      }
      this.#views.set(viewId, { current: fileId, positions })
      changed = true
    }
    if (changed) this.#emit()
  }

  /** Forget this view's positions. Even the last close keeps the file's unsaved edits. */
  close(viewId: string) {
    if (this.#views.delete(viewId)) this.#emit()
  }

  position(viewId: string, patch: Partial<Position>) {
    const view = this.view(viewId)
    const next = update(view, patch, this.file(view.fileId).text.length)
    if (next === view) return
    read(this.#views, viewId).positions.set(view.fileId, next)
    this.#emit()
  }

  /** Apply one replacement. Selection coordinates for the writer refer to the new text. */
  replace(viewId: string, edit: Edit, selection?: Selection) {
    const { fileId } = this.view(viewId)
    const file = read(this.#files, fileId)
    const before = file.state.text
    const { from, to, insert } = edit
    offset(from, before.length)
    offset(to, before.length)
    if (from > to || typeof insert !== 'string') throw new TypeError('Invalid replacement.')
    const text = before.slice(0, from) + insert + before.slice(to)
    const end = from + insert.length
    const anchor = selection ? offset(selection.anchor, text.length) : end
    const head = selection ? offset(selection.head, text.length) : end
    if (text === before) return this.position(viewId, { anchor, head })
    file.state = Object.freeze({ id: fileId, text, dirty: text !== file.saved })
    for (const [id, session] of this.#views) {
      // Include positions remembered while the other view is showing another file.
      const current = session.positions.get(fileId)
      if (!current) continue
      const range = id === viewId ? { anchor, head } : mapSelection(current, edit)
      session.positions.set(fileId, update(current, range, text.length))
    }
    this.#emit()
  }

  /** Convenience adapter for input elements that give you the entire next value. */
  setText(viewId: string, text: string, selection?: Selection) {
    if (typeof text !== 'string') throw new TypeError('Expected plain text.')
    const before = this.file(this.view(viewId).fileId).text
    const edit = textChange(before, text, selection?.head)
    this.replace(viewId, edit, selection)
  }

  /**
   * Pass changed files once each to a single writer. Acknowledge exactly what it
   * received, even when typing continues before the promise resolves.
   */
  async save<T>(write: (files: readonly TextFile[]) => T | Promise<T>): Promise<T | undefined> {
    if (this.#saving) throw new Error('A save is already in progress.')
    const changes: TextFile[] = []
    for (const { state } of this.#files.values()) {
      if (state.dirty) changes.push(Object.freeze({ id: state.id, text: state.text }))
    }
    if (!changes.length) return undefined
    this.#saving = true
    try {
      this.#emit()
      const result = await write(Object.freeze(changes))
      for (const { id, text } of changes) {
        const file = read(this.#files, id)
        file.saved = text
        file.state = Object.freeze({ id, text: file.state.text, dirty: file.state.text !== text })
      }
      return result
    } finally {
      this.#saving = false
      this.#emit()
    }
  }
}
