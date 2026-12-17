import { useLayoutEffect, useRef } from 'react'
import type { FileViews } from '@fi3ld-org/file-views'
import type { ViewNavigation } from '../src/navigation.js'
import { Icon } from './Icon.js'

function selection(el: HTMLTextAreaElement) {
  const { selectionStart: from, selectionEnd: to, selectionDirection } = el
  return selectionDirection === 'backward' ? { anchor: to, head: from } : { anchor: from, head: to }
}

type Props = {
  model: FileViews
  nav: ViewNavigation
  id: string
  four: boolean
  mirror: () => void
  step: (direction: 'back' | 'forward') => void
}

export function Editor({ model, id, mirror, four, nav, step }: Props) {
  const action = four ? 'Open in adjacent pane' : 'Open in both panes'
  const view = model.view(id)
  const file = model.file(view.fileId)
  const input = useRef<HTMLTextAreaElement>(null)
  const { anchor, head, scrollLeft, scrollTop } = view

  // Keep the native control alive. Only the active editor receives keyboard focus.
  useLayoutEffect(() => {
    const el = input.current!
    const range = selection(el)
    if (range.anchor !== anchor || range.head !== head) {
      el.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), anchor > head ? 'backward' : 'forward')
    }
  }, [file.text, file.id, anchor, head])

  // Scroll and selection events can arrive in either order. A scroll must
  // never reapply the previous range before the selection event arrives.
  useLayoutEffect(() => {
    const el = input.current!
    if (el.scrollTop !== scrollTop) el.scrollTop = scrollTop
    if (el.scrollLeft !== scrollLeft) el.scrollLeft = scrollLeft
  }, [file.text, file.id, scrollLeft, scrollTop])

  const lines = file.text.split('\n')
  const prefix = file.text.slice(0, head)
  const line = prefix.split('\n').length
  const leaf = file.id.split('/').pop()!
  const folder = file.id.slice(0, -leaf.length)
  return <section className="editor" aria-label={`Pane ${id}`} data-editor={id}>
    <header className="tab">
      {nav.trail(id).files.length > 1 && <div className="trail">
        {(['back', 'forward'] as const).map(direction => {
          const back = direction === 'back'
          const label = (back ? 'Back' : 'Forward') + ' in pane ' + id
          return <button key={direction} className="icon" title={label} aria-label={label}
            disabled={back ? !nav.canBack(id) : !nav.canForward(id)} onClick={() => step(direction)}>
            <Icon name={direction} size={16}/>
          </button>
        })}
      </div>}
      <Icon name={file.id.endsWith('.md') ? 'file' : 'code'}/>
      <span className="filename" title={file.id}><span>{folder}</span>{leaf}</span>
      {file.dirty && <span className="dot" role="img" aria-label="Unsaved edits"/>}
      <button className="icon mirror" title={action} aria-label={action} onClick={mirror}>
        <Icon name="right" size={18}/>
      </button>
    </header>
    <div className="writing">
      <div className="gutter" aria-hidden="true">
        <pre style={{ transform: `translateY(-${scrollTop}px)` }}>{lines.map((_, i) => i + 1).join('\n')}</pre>
      </div>
      <textarea ref={input} wrap="off" spellCheck={false} aria-label={`${id} · ${file.id}`}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" maxLength={32000} value={file.text}
        onChange={event => {
          const el = event.currentTarget
          const top = el.scrollTop, left = el.scrollLeft
          model.setText(id, el.value, selection(el))
          model.position(id, { scrollTop: Math.max(0, top), scrollLeft: Math.max(0, left) })
        }}
        onSelect={event => model.position(id, selection(event.currentTarget))}
        onBlur={event => model.position(id, selection(event.currentTarget))}
        onScroll={event => model.position(id, {
          scrollTop: Math.max(0, event.currentTarget.scrollTop),
          scrollLeft: Math.max(0, event.currentTarget.scrollLeft),
        })}/>
    </div>
    <footer><span>{file.id.endsWith('.md') ? 'Markdown' : file.id.endsWith('.ts') ? 'TypeScript' : 'CSS'}</span>
      <span>Ln {line}, Col {head - prefix.lastIndexOf('\n')}</span>
    </footer>
  </section>
}
