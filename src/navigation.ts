import type { FileViews } from './index.js'

export type Trail = Readonly<{ id: string; files: readonly string[]; index: number }>
export type NavigationState = Readonly<{
  version: 1
  active: string
  views: readonly Trail[]
}>
export type NavigationChange = 'visit' | 'focus' | 'restore'
type Listener = (change: NavigationChange) => void

function trail(id: string, files: string[], index: number): Trail {
  return Object.freeze({ id, files: Object.freeze(files), index })
}

function snapshot(active: string, views: Trail[]): NavigationState {
  return Object.freeze({ version: 1, active, views: Object.freeze(views) })
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Optional navigation for a fixed set of already open views. Use this controller
 * for file switches and FileViews for editing, positioning and saving.
 */
export class ViewNavigation {
  readonly #model: FileViews
  readonly #limit: number
  readonly #listeners = new Set<Listener>()
  #state: NavigationState

  constructor(model: FileViews, viewIds: readonly string[], options: { limit?: number } = {}) {
    const limit = options.limit ?? 50
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Expected a positive history limit.')
    if (!viewIds.length || new Set(viewIds).size !== viewIds.length) throw new Error('Expected distinct open views.')
    this.#model = model
    this.#limit = limit
    this.#state = snapshot(viewIds[0]!, viewIds.map(id => trail(id, [model.view(id).fileId], 0)))
  }

  get active() { return this.#state.active }
  readonly snapshot = () => this.#state
  readonly subscribe = (listener: Listener) => {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  trail(viewId: string): Trail {
    const view = this.#state.views.find(item => item.id === viewId)
    if (!view) throw new RangeError('Unknown navigation view.')
    return view
  }

  canBack(viewId: string) { return this.trail(viewId).index > 0 }
  canForward(viewId: string) {
    const { files, index } = this.trail(viewId)
    return index < files.length - 1
  }

  #apply(state: NavigationState, change: NavigationChange) {
    this.#state = state
    if (change !== 'focus') {
      this.#model.openMany(state.views.map(view => ({ viewId: view.id, fileId: view.files[view.index]! })))
    }
    for (const listener of [...this.#listeners]) listener(change)
    return true
  }

  focus(viewId: string) {
    if (this.active === viewId) return false
    this.trail(viewId)
    return this.#apply(Object.freeze({ ...this.#state, active: viewId }), 'focus')
  }

  #visit(next: Trail) {
    const views = this.#state.views.map(view => view.id === next.id ? next : view)
    return this.#apply(snapshot(next.id, views), 'visit')
  }

  /** Visiting a new destination discards only this view's forward path. */
  open(viewId: string, fileId: string) {
    const { files, index } = this.trail(viewId)
    if (files[index] === fileId) return this.focus(viewId)
    this.#model.file(fileId)
    const next = files.slice(Math.max(0, index + 2 - this.#limit), index + 1)
    next.push(fileId)
    return this.#visit(trail(viewId, next, next.length - 1))
  }

  #step(viewId: string, delta: number) {
    const view = this.trail(viewId)
    const index = view.index + delta
    if (index < 0 || index >= view.files.length) return false
    return this.#visit(Object.freeze({ ...view, index }))
  }

  back(viewId: string) { return this.#step(viewId, -1) }
  forward(viewId: string) { return this.#step(viewId, 1) }

  /** Reject stale, incomplete or malformed JSON before changing any pane. */
  restore(input: unknown): boolean {
    if (!record(input) || input.version !== 1 || typeof input.active !== 'string' ||
        !Array.isArray(input.views) || input.views.length !== this.#state.views.length) return false
    const pending = new Set(this.#state.views.map(view => view.id))
    if (!pending.has(input.active)) return false
    const views: Trail[] = []
    for (const item of input.views) {
      if (!record(item) || typeof item.id !== 'string' || !pending.delete(item.id) ||
          !Array.isArray(item.files) || item.files.length > this.#limit ||
          typeof item.index !== 'number' || !Number.isInteger(item.index) ||
          item.index < 0 || item.index >= item.files.length) return false
      const files: string[] = []
      for (const id of item.files) {
        if (typeof id !== 'string' || id === files.at(-1)) return false
        try { this.#model.file(id) } catch { return false }
        files.push(id)
      }
      views.push(trail(item.id, files, item.index))
    }
    return this.#apply(snapshot(input.active, views), 'restore')
  }
}
