import { useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { FileViews } from '@fi3ld-org/file-views'
import { Split, createSplit, focusPane, type SplitState } from '@fi3ld-org/split'
import './modules/split/style.css'
import './style.css'
import { Editor } from './Editor.js'
import { Explorer } from './Explorer.js'
import { Commit, History, request, type Project } from './Dialogs.js'
import { Icon } from './Icon.js'

const narrow = matchMedia('(max-width: 760px)')
const second = (stacked: boolean) => stacked ? 'left-bottom' : 'right-top'
function layout(stacked: boolean, active = 'A') {
  return createSplit({
    slots: { 'left-top': 'A', [second(stacked)]: 'B' },
    focus: active === 'A' ? 'left-top' : second(stacked),
  })
}
function activePane(split: SplitState) { return split.slots[split.focus]! }

function App({ initial }: { initial: Project }) {
  const [model] = useState(() => {
    const files = new FileViews(initial.files)
    files.open('A', 'docs/notes.md')
    files.open('B', 'docs/notes.md')
    const text = files.file('docs/notes.md').text
    const start = text.indexOf('## Before publishing')
    if (start >= 0) {
      const row = text.slice(0, start).split('\n').length - 1
      files.position('B', { anchor: start, head: start, scrollTop: row * 24 })
    }
    return files
  })
  useSyncExternalStore(model.subscribe, model.version)
  const [state, setState] = useState(() => layout(narrow.matches))
  const [explore, showFiles] = useState(!narrow.matches)
  const [history, setHistory] = useState(initial.history)
  const [base, setBase] = useState(initial.base)
  const [dialog, show] = useState<'history' | 'commit' | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const paths = initial.files.map(item => item.id)
  const dirty = paths.filter(path => model.file(path).dirty)
  const active = activePane(state)
  const path = model.view(active).fileId
  const linked = model.view('A').fileId === model.view('B').fileId

  useEffect(() => {
    function resize() {
      setState(old => layout(narrow.matches, activePane(old)))
      showFiles(!narrow.matches)
    }
    function key(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (!dialog && model.dirty && !model.saving) show('commit')
      }
      if (event.key === 'Escape' && narrow.matches && !dialog) showFiles(false)
    }
    function leave(event: BeforeUnloadEvent) {
      if (model.dirty || model.saving) event.preventDefault()
    }
    narrow.addEventListener('change', resize)
    window.addEventListener('keydown', key)
    window.addEventListener('beforeunload', leave)
    return () => {
      narrow.removeEventListener('change', resize)
      window.removeEventListener('keydown', key)
      window.removeEventListener('beforeunload', leave)
    }
  }, [model, dialog])

  function open(file: string, id = active) {
    const slot = id === 'A' ? 'left-top' : second(narrow.matches)
    model.open(id, file)
    setState(old => focusPane(old, slot))
    if (narrow.matches) showFiles(false)
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>(`[data-editor="${id}"] textarea`)?.focus({ preventScroll: true })
    })
  }

  async function save(message: string) {
    show(null)
    setError('')
    try {
      const result = await model.save(files => request<{ base: string; subject: string }>('commit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base, files, message }),
      }))
      if (!result) return
      setBase(result.base)
      setHistory(old => [{ oid: result.base, subject: result.subject }, ...old].slice(0, 50))
      setSaved(`Committed ${result.base.slice(0, 7)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Commit failed. Your edits are still here.')
    }
  }

  return <main>
    <header className="toolbar">
      <h1><span className="mark"><Icon name="split" size={21}/></span>File Views</h1>
      <span className="project">Handbook</span>
      <span className="branch"><Icon name="branch" size={15}/>main</span>
      <div className="actions">
        <button className="icon" aria-label="Toggle files" aria-expanded={explore}
          title="Toggle files" onClick={() => showFiles(!explore)}><Icon name="menu"/></button>
        <button aria-label="History" onClick={() => show('history')}><Icon name="history"/><span>History</span></button>
        <button className="primary" disabled={!dirty.length || model.saving} onClick={() => show('commit')}>
          <Icon name="commit" size={18}/>{model.saving ? 'Saving' : 'Commit'}
          {dirty.length > 0 && <span className="count">{dirty.length}</span>}
        </button>
      </div>
    </header>
    <div className="body">
      {explore && <Explorer model={model} paths={paths} active={path} open={open}/>}
      <div className="panes">
        <Split state={state} onChange={setState} label="Editors" getPaneLabel={({ view }) => `Editor ${view}`}>
          {({ view }) => <Editor model={model} id={view}
            mirror={() => open(model.view(view).fileId, view === 'A' ? 'B' : 'A')}/>}
        </Split>
      </div>
    </div>
    <footer className="status">
      <span className="pair"><Icon name={linked ? 'link' : 'split'} size={16}/>
        {linked ? 'One file · Two views' : 'Two files'}</span>
      <span className="hint">{linked ? 'Edit on either side. Each pane scrolls independently.'
        : 'Drag a file to either pane or click to open it in the active one.'}</span>
      <span className="result" role="status">{model.saving ? 'Saving…' : dirty.length
        ? `${dirty.length} changed file${dirty.length === 1 ? '' : 's'}`
        : <><Icon name="check" size={15}/>{saved || 'All changes saved'}</>}</span>
    </footer>
    {error && <div role="alert">{error}<button onClick={() => setError('')}>Dismiss</button></div>}
    {dialog === 'history' && <History entries={history} path={path} close={() => show(null)}/>}
    {dialog === 'commit' && <Commit paths={dirty} save={save} close={() => show(null)}/>}
  </main>
}

const root = createRoot(document.getElementById('root')!)
request<Project>('project').then(initial => root.render(<App initial={initial}/>))
  .catch(() => root.render(<p role="alert">Couldn’t open the demo. Check the local server and reload.</p>))
