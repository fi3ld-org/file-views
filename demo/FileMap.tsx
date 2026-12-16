import { useEffect, useRef, useState } from 'react'
import { layoutTree } from '@fi3ld-org/map'
import { Dialog } from './Dialogs.js'
import { Icon } from './Icon.js'
import { fileTree } from './tree.js'

const compact = matchMedia('(max-width: 650px)')

function center(el: HTMLElement) {
  el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
}

export function FileMap({ paths, active, dirty, open, close }: {
  paths: string[]; active: string; dirty: string[]; open: (id: string) => void; close: () => void
}) {
  const view = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [small, setSmall] = useState(compact.matches)
  const [folded, fold] = useState(new Set<string>())
  const tree = layoutTree(fileTree(paths, small ? null : 'Handbook'), {
    collapsed: folded, rankGap: small ? 24 : 62, siblingGap: 12, familyGap: 25,
    size: node => ({ width: small ? node.childCount ? 96 : 122 : 148, height: 40 }),
  })
  const { width, height } = tree.bounds
  useEffect(() => {
    const el = view.current!
    const observer = new ResizeObserver(() => center(el))
    const resized = () => setSmall(compact.matches)
    compact.addEventListener('change', resized)
    observer.observe(el)
    center(el)
    return () => { observer.disconnect(); compact.removeEventListener('change', resized) }
  }, [width, height])

  function activate(id: string, folder: boolean) {
    if (!folder) return open(id)
    const next = new Set(folded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    fold(next)
  }

  return <Dialog title="File map" close={close} className="map">
    <div className="map-viewport" ref={view} tabIndex={0} role="group" aria-label="Handbook files"
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary || (event.target as Element).closest('button')) return
        const el = event.currentTarget
        el.setPointerCapture(event.pointerId)
        drag.current = { id: event.pointerId, x: event.clientX + el.scrollLeft, y: event.clientY + el.scrollTop }
      }}
      onPointerMove={event => {
        const start = drag.current
        if (start?.id === event.pointerId && (event.buttons & 1))
          event.currentTarget.scrollTo(start.x - event.clientX, start.y - event.clientY)
      }}
      onLostPointerCapture={() => { drag.current = null }}>
      <div className="map-surface"><div className="map-canvas" style={{ width, height }}>
        <svg width={width} height={height} aria-hidden="true">
          {tree.edges.map(edge => <path key={edge.target} d={edge.path}/>)}
        </svg>
        {tree.nodes.map(node => {
          const { id, x, y, width, height } = node
          const folder = node.childCount > 0
          const expanded = !folded.has(id)
          return <button key={id} style={{ left: x, top: y, width, height }}
            aria-current={id === active ? 'true' : undefined}
            aria-expanded={folder ? expanded : undefined}
            className={folder ? 'folder' : 'file'} onClick={() => activate(id, folder)}>
            <Icon name={folder ? expanded ? 'open' : 'folder' : id.endsWith('.md') ? 'file' : 'code'}/>
            {id.split('/').pop()}
            {folder && <Icon name={expanded ? 'down' : 'chevron'} size={14}/>}
            {dirty.includes(id) && <span className="dot" role="img" aria-label="Unsaved"/>}
          </button>
        })}
      </div></div>
    </div>
    <div className="map-help">
      <p>Choose a file to open it in the active pane.</p>
      <button onClick={() => center(view.current!)}>Center map</button>
    </div>
  </Dialog>
}
