import { useEffect, useRef, useState } from 'react'
import { visibleTree } from '@fi3ld-org/map'
import { bindDrag, type Point } from '@fi3ld-org/gestures'
import type { FileViews } from '@fi3ld-org/file-views'
import { Icon } from './Icon.js'

type Show = (path: string, pane?: string) => void
function target(point: Point) {
  return document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-editor]')
}

function FileButton({ path, active, dirty, open }: {
  path: string; active: boolean; dirty: boolean; open: Show
}) {
  const button = useRef<HTMLButtonElement>(null)
  const current = useRef(open)
  current.current = open
  const label = path.split('/').pop()!
  useEffect(() => {
    const el = button.current!
    const tag = document.createElement('span')
    tag.className = 'drag-label'
    tag.textContent = label
    tag.setAttribute('aria-hidden', 'true')
    let highlighted: HTMLElement | null | undefined
    function clear() {
      tag.remove()
      highlighted?.removeAttribute('data-drop')
    }
    const drag = bindDrag(el, {
      onStart: () => document.body.append(tag),
      onPreview: ({ point }) => {
        tag.style.transform = `translate(${point.x + 12}px,${point.y + 12}px)`
        highlighted?.removeAttribute('data-drop')
        highlighted = target(point)
        highlighted?.setAttribute('data-drop', '')
      },
      onCommit: ({ point }) => {
        clear()
        const pane = target(point)?.dataset.editor
        if (pane) current.current(path, pane)
      },
      onCancel: clear,
    })
    return () => { drag.destroy(); clear() }
  }, [path, label])
  return <button ref={button} className="file" aria-current={active ? 'true' : undefined}
    onClick={() => open(path)} title={`Open ${path} in the active pane or drag to a pane`}>
    <Icon name={path.endsWith('.md') ? 'file' : 'code'}/>{label}
    {dirty && <span className="dot" aria-label="Unsaved" role="img"/>}
  </button>
}

export function Explorer({ model, paths, active, open }: {
  model: FileViews; paths: string[]; active: string; open: Show
}) {
  const [folded, fold] = useState(new Set<string>())
  const items = paths.map(id => ({ id, parentId: id.includes('/') ? id.split('/')[0]! : null }))
  const folders = [...new Set(items.flatMap(item => item.parentId ? [item.parentId] : []))]
  const nodes = visibleTree([...folders.map(id => ({ id, parentId: null })), ...items], { collapsed: folded })
  return <nav aria-label="Files" className="explorer">
    <h2>Files</h2>
    {nodes.map(node => {
      const { id } = node
      const closed = folded.has(id)
      return <div key={id} style={{ paddingLeft: node.depth * 20 }}>
        {node.childCount > 0
          ? <button className="folder" aria-expanded={!closed} onClick={() => {
              const next = new Set(folded)
              if (closed) next.delete(id)
              else next.add(id)
              fold(next)
            }}>
              <Icon name="chevron" size={14}/><Icon name={closed ? 'folder' : 'open'} />{id}
            </button>
          : <FileButton path={id} active={active === id} dirty={model.file(id).dirty} open={open}/>}
      </div>
    })}
  </nav>
}
