import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Split, SLOTS, createSplit, focusPane, occupiedSlots, type SplitState } from '@fi3ld-org/split'
import './modules/split/style.css'
import './style.css'
import { Editor } from './Editor.js'
import { Explorer } from './Explorer.js'
import { Branches, Commit, History } from './Dialogs.js'
import { FileMap } from './FileMap.js'
import { Icon } from './Icon.js'
import { request, useBook } from './book.js'
import type { Project } from './repository.js'

const neighbor: Record<string, string> = { A: 'B', B: 'A', C: 'D', D: 'C' }
const narrow = matchMedia('(max-width: 760px)')
const activePane = (state: SplitState) => state.slots[state.focus]!
function layout(four: boolean, previous?: SplitState) {
  const slots = four
    ? { 'left-top': 'A', 'right-top': 'B', 'left-bottom': 'C', 'right-bottom': 'D' }
    : { 'left-top': 'A', [narrow.matches ? 'left-bottom' : 'right-top']: 'B' }
  const active = previous ? activePane(previous) : 'A'
  const keep = four ? active : active === 'D' ? 'B' : active === 'C' ? 'A' : active
  const focus = SLOTS.find(slot => slots[slot] === keep) ?? 'left-top'
  return createSplit({ slots, focus, ...(previous ? { ratios: previous.ratios } : {}) })
}

function App({ initial }: { initial: Project }) {
  const book = useBook(initial)
  const { model, branch } = book
  const [state, setState] = useState(() => layout(false))
  const [explore, showFiles] = useState(!narrow.matches)
  const [dialog, show] = useState<'history' | 'commit' | 'branches' | 'map' | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const paths = initial.files.map(item => item.id)
  const dirty = paths.filter(path => model.file(path).dirty)
  const active = activePane(state)
  const path = model.view(active).fileId
  const views = occupiedSlots(state)
  const four = views.length === 4
  const unique = new Set(views.map(slot => model.view(state.slots[slot]!).fileId)).size
  const close = () => show(null)

  useEffect(() => {
    function resize() {
      setState(old => occupiedSlots(old).length === 4 ? old : layout(false, old))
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
    const slot = views.find(key => state.slots[key] === id)
    if (!slot) return
    model.open(id, file)
    setState(old => focusPane(old, slot))
    if (narrow.matches) showFiles(false)
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>(`[data-editor="${id}"] textarea`)?.focus({ preventScroll: true })
    })
  }

  async function save(message: string) {
    close()
    setError('')
    try {
      const oid = await book.commit(message)
      if (oid) setSaved(`Committed ${oid.slice(0, 7)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Commit failed. Your edits are still here.')
    }
  }

  return <main>
    <header className="toolbar">
      <h1><span className="mark"><Icon name="split" size={21}/></span>File Views</h1>
      <span className="project">Handbook</span>
      <button className="branch" aria-label={`Branches, current branch ${branch}`} title={`Switch or create a branch · ${branch}`}
        disabled={model.saving} aria-haspopup="dialog" onClick={() => show('branches')}>
        <Icon name="branch" size={16}/><span>{branch}</span><Icon name="down" size={14}/>
      </button>
      <div className="view-actions">
        <button aria-label="Toggle files" aria-expanded={explore}
          title="Toggle files" onClick={() => showFiles(!explore)}><Icon name="menu"/>Files</button>
        <button aria-haspopup="dialog" onClick={() => show('map')}><Icon name="map"/>Map</button>
        <div className="layouts" role="group" aria-label="Layout">
          <button aria-label="Two panes" title="Two panes" aria-pressed={!four} onClick={() => setState(layout(false, state))}>
            <Icon name="two"/>2<span> panes</span></button>
          <button aria-label="Four panes" title="Four panes" aria-pressed={four} onClick={() => setState(layout(true, state))}>
            <Icon name="grid"/>4<span> panes</span></button>
        </div>
      </div>
      <div className="actions">
        <button aria-label="History" aria-haspopup="dialog" title="History" onClick={() => show('history')}><Icon name="history"/><span>History</span></button>
        <button className="primary" aria-haspopup="dialog" disabled={!dirty.length || model.saving} onClick={() => show('commit')}>
          <Icon name="commit" size={18}/>{model.saving ? 'Saving' : 'Commit'}
          {dirty.length > 0 && <span className="count">{dirty.length}</span>}
        </button>
      </div>
    </header>
    <div className="body">
      {explore && <Explorer model={model} paths={paths} active={path} open={open}/>}
      <div className="panes" data-layout={four ? 4 : 2}>
        <Split state={state} onChange={setState} label="Editors" getPaneLabel={({ view }) => `Editor ${view}`}>
          {({ view }) => <Editor model={model} id={view} four={four}
            mirror={() => open(model.view(view).fileId, neighbor[view]!)}/>}
        </Split>
      </div>
    </div>
    <footer className="status">
      <span className="pair"><Icon name={unique < views.length ? 'link' : 'split'} size={16}/>
        {four ? `${unique} file${unique === 1 ? '' : 's'} · 4 views` : unique === 1 ? 'One file · Two views' : 'Two files'}</span>
      <span className="hint">{unique === 1 ? 'Edits appear in every view. Each pane scrolls independently.'
        : 'Drag a file to a pane or click to open it in the active one.'}</span>
      <span className="result" role="status">{model.saving ? 'Saving…' : dirty.length
        ? `${dirty.length} changed file${dirty.length === 1 ? '' : 's'}`
        : <><Icon name="check" size={15}/>{saved || 'All changes saved'}</>}</span>
    </footer>
    {error && <div role="alert">{error}<button onClick={() => setError('')}>Dismiss</button></div>}
    {dialog === 'history' && <History entries={book.history} branch={branch} path={path} close={close}/>}
    {dialog === 'commit' && <Commit paths={dirty} save={save} branch={branch} close={close}/>}
    {dialog === 'map' && <FileMap paths={paths} active={path} dirty={dirty} close={close} open={file => { close(); open(file) }}/>}
    {dialog === 'branches' && <Branches branch={branch} dirty={model.dirty}
      select={book.switchBranch} create={book.createBranch} close={close}
      changed={() => { close(); setSaved(''); setError('') }}/>}
  </main>
}

const root = createRoot(document.getElementById('root')!)
request<Project>('project').then(initial => root.render(<App initial={initial}/>))
  .catch(() => root.render(<p role="alert">Couldn’t open the demo. Check the local server and reload.</p>))
