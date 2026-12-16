import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { TextFile } from '@fi3ld-org/file-views'
import { Icon } from './Icon.js'

export type Entry = { oid: string; subject: string }
export type Project = { files: TextFile[]; history: Entry[]; base: string }

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api/' + path, init)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'The editor could not reach Git.')
  return data
}

function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-label={title} onCancel={close}>
    <header>
      <h2>{title}</h2>
      <button className="icon" aria-label="Close dialog" onClick={close}><Icon name="close"/></button>
    </header>
    {children}
  </dialog>
}

export function Commit({ paths, close, save }: {
  paths: string[]; close: () => void; save: (message: string) => void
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
      <button className="primary" type="submit" disabled={!message.trim()}><Icon name="commit"/>Commit to main</button>
    </form>
  </Dialog>
}

export function History({ entries, path, close }: { entries: Entry[]; path: string; close: () => void }) {
  const [oid, setOid] = useState(entries[0]!.oid)
  const [file, setFile] = useState(path)
  const [files, setFiles] = useState<TextFile[]>([])
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setFiles([])
    setError(false)
    request<TextFile[]>(`snapshot/${oid}`, { signal: controller.signal }).then(values => {
      if (!controller.signal.aborted) setFiles(values)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [oid])
  return <Dialog title="Commit history" close={close}>
    <div className="history">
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
