import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { TextFile } from '@fi3ld-org/file-views'
import { Icon } from './Icon.js'
import { request } from './book.js'
import { validName, type Branch } from './repository.js'

type Entry = { oid: string; subject: string }

export function Dialog({ title, children, close, busy, className }: {
  title: string; children: ReactNode; close: () => void; busy?: boolean; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-label={title} className={className} onCancel={event => {
    event.preventDefault()
    if (!busy) close()
  }}>
    <header>
      <h2>{title}</h2>
      <button className="icon" aria-label="Close dialog" onClick={close} disabled={busy}><Icon name="close"/></button>
    </header>
    {children}
  </dialog>
}

export function Commit({ paths, close, save, branch }: {
  paths: string[]; branch: string; close: () => void; save: (message: string) => void
}) {
  const [message, setMessage] = useState(paths.length === 1 ? `Edit ${paths[0]}` : `Edit ${paths.length} files`)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.select() }, [])
  return <Dialog title="Commit changes" close={close}>
    <form onSubmit={event => {
      event.preventDefault()
      if (message.trim()) save(message.trim())
    }}>
      <label>Commit message
        <input ref={input} value={message} onChange={e => setMessage(e.target.value)} required maxLength={100}/>
      </label>
      <ul>{paths.map(path => <li key={path}><Icon name="file"/>{path}</li>)}</ul>
      <p>Saved in a temporary Git repository until you stop the demo server.</p>
      <button className="primary" type="submit" disabled={!message.trim()}><Icon name="commit"/>Commit to {branch}</button>
    </form>
  </Dialog>
}

export function History({ entries, path, close, branch }: { entries: Entry[]; path: string; branch: string; close: () => void }) {
  const [oid, setOid] = useState(entries[0]!.oid)
  const [file, setFile] = useState(path)
  const [files, setFiles] = useState<TextFile[]>([])
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setFiles([])
    setError(false)
    request<TextFile[]>(`snapshot/${oid}?branch=${encodeURIComponent(branch)}`, undefined, controller.signal).then(values => {
      if (!controller.signal.aborted) setFiles(values)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [oid, branch])
  return <Dialog title="Commit history" close={close}>
    <div className="history">
      <p className="current-branch"><Icon name="branch"/>{branch}</p>
      <label>Revision
        <select value={oid} onChange={event => setOid(event.target.value)}>
          {entries.map(item => <option key={item.oid} value={item.oid}>
            {item.oid.slice(0, 7)} · {item.subject}
          </option>)}
        </select>
      </label>
      <label>File
        <select value={file} onChange={event => setFile(event.target.value)}>
          {files.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
        </select>
      </label>
      {error ? <p role="alert">Couldn’t load that revision. Reopen history to try again.</p>
        : <textarea readOnly aria-label="Saved text" value={files.find(row => row.id === file)?.text ?? ''}/>}
      <p>Read-only snapshot. The editor keeps your current changes.</p>
    </div>
  </Dialog>
}

export function Branches({ branch, dirty, close, select, create, changed }: {
  branch: string; dirty: boolean; close: () => void; changed: () => void
  select: (name: string) => Promise<void>; create: (name: string) => Promise<void>
}) {
  const [branches, setBranches] = useState<Branch[]>([])
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const name = input.trim()
  const duplicate = branches.some(item => item.name.toLowerCase() === name.toLowerCase())
  useEffect(() => {
    const controller = new AbortController()
    request<Branch[]>('branches', undefined, controller.signal).then(setBranches)
      .catch(() => { if (!controller.signal.aborted) setError('Couldn’t load the branches. Reopen this dialog to try again.') })
    return () => controller.abort()
  }, [])

  async function change(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      changed()
    } catch (reason) {
      setBusy(false)
      setError(reason instanceof Error ? reason.message : 'Couldn’t change branch.')
    }
  }

  return <Dialog title="Branches" close={close} busy={busy}>
    {dirty && <p className="branch-note">Commit your edits before switching, or create a branch to take them with you.</p>}
    <div className="branch-list">
      {branches.map(item =>
        <button key={item.name} aria-current={branch === item.name ? 'true' : undefined}
          disabled={busy || dirty || branch === item.name} onClick={() => change(() => select(item.name))}>
          <Icon name={branch === item.name ? 'check' : 'branch'}/><span>{item.name}</span>
          <code aria-hidden="true">{item.oid.slice(0, 7)}</code>
        </button>)}
    </div>
    <form onSubmit={event => {
      event.preventDefault()
      if (validName(name) && !duplicate && !busy) void change(() => create(name))
    }}>
      <label>New branch name
        <input value={input} placeholder="release-notes" autoComplete="off" maxLength={40}
          spellCheck={false} onChange={event => { setInput(event.target.value); setError('') }}/>
      </label>
      <p>{duplicate ? 'That branch already exists.' : name && !validName(name)
        ? 'Start with a letter or number. Use letters, numbers, hyphens or underscores.'
        : <>Start from <strong>{branch}</strong> and switch to the new branch.</>}</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy || !validName(name) || duplicate}>
        <Icon name="branch"/>Create branch
      </button>
    </form>
  </Dialog>
}
