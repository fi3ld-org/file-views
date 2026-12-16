// The demo has a fixed set of plain text files. Git supplies immutable revisions
// and branch heads. No working tree or shared "current branch" is required.
export type Entry = { oid: string; subject: string; timestamp: number }
export type Branch = { name: string; oid: string }
type Text = { id: string; text: string }
export type Project = { files: Text[]; history: Entry[]; base: string; branch: string }
type Change = { branch: string; base: string; files: Text[]; message: string }

export interface Repository {
  branches(): Promise<Branch[]>
  history(oid: string): Promise<Entry[]>
  files(oid: string): Promise<Text[]>
  fork(name: string, from: string): Promise<void>
  commit(change: Change): Promise<string>
}

export class RequestError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export function validName(name: string) {
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(name) && name.toUpperCase() !== 'HEAD'
}

function changes(input: unknown, paths: ReadonlySet<string>) {
  if (!Array.isArray(input) || !input.length || input.length > paths.size)
    throw new RequestError('Choose at least one file to commit.')
  const seen = new Set<string>()
  return input.map((file): Text => {
    if (!file || !paths.has(file.id) || seen.has(file.id) ||
        typeof file.text !== 'string' || file.text.length > 32_000) {
      throw new RequestError('Check the file names and keep each file under 32,000 characters.')
    }
    seen.add(file.id)
    return { id: file.id, text: file.text }
  })
}

export function editorApi(store: Repository, paths: ReadonlySet<string>) {
  return async (path: string, body?: unknown) => {
    const url = new URL(path, 'http://localhost')
    const branches = await store.branches()
    if (body === undefined && path === '/api/branches') return branches
    const input = (body ?? {}) as Record<string, unknown>
    const branch = body === undefined ? url.searchParams.get('branch') ?? 'main' : input.branch
    const head = branches.find(item => item.name === branch)
    if (!head) throw new RequestError('Unknown branch.', 404)
    const { name, oid } = head
    if (body === undefined) {
      if (url.pathname === '/api/project') {
        return { branch: name, base: oid, files: await store.files(oid), history: await store.history(oid) }
      }
      const revision = /^\/api\/snapshot\/([0-9a-f]{40})$/.exec(url.pathname)?.[1]
      if (!revision || !(await store.history(oid)).some(entry => entry.oid === revision))
        throw new RequestError('Unknown revision on this branch.', 404)
      return store.files(revision)
    }
    if (typeof input.base !== 'string' || !/^[a-f0-9]{40}$/.test(input.base))
      throw new RequestError('Missing revision.')
    if (path === '/api/branch') {
      const next = input.name
      if (typeof next !== 'string' || !validName(next)) throw new RequestError('Use a name like release-notes.')
      if (branches.some(item => item.name.toLowerCase() === next.toLowerCase()))
        throw new RequestError('That branch already exists.', 409)
      // A stale tab may still rescue its edits by forking its original base.
      if (input.base !== oid && !(await store.history(oid)).some(entry => entry.oid === input.base))
        throw new RequestError('Unknown starting revision.', 409)
      await store.fork(next, input.base)
      return { branch: next }
    }
    if (path !== '/api/commit') throw new RequestError('Unknown route.', 404)
    if (input.base !== oid) throw new RequestError(
      'Another tab saved first. Your edits are still here. Create a new branch to save them separately.', 409)
    const message = input.message
    if (typeof message !== 'string' || !message.trim() || message.length > 100 || /[\r\n\0]/.test(message))
      throw new RequestError('Enter a single line of up to 100 characters.')
    const base = await store.commit({ branch: name, base: oid, files: changes(input.files, paths), message: message.trim() })
    return { base, subject: message.trim() }
  }
}
