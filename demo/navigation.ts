import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { SLOTS, createSplit, focusPane, occupiedSlots, type SplitState } from '@fi3ld-org/split'
import type { FileViews } from '@fi3ld-org/file-views'
import { ViewNavigation } from '../src/navigation.js'

export const narrow = matchMedia('(max-width: 760px)')
const ids = ['A', 'B', 'C', 'D']
const standalone = window.top === window
const activePane = (state: SplitState) => state.slots[state.focus]!
const isGrid = (state: SplitState) => occupiedSlots(state).length === 4

function layout(four: boolean, active: string, previous?: SplitState) {
  const slots = four
    ? { 'left-top': 'A', 'right-top': 'B', 'left-bottom': 'C', 'right-bottom': 'D' }
    : { 'left-top': 'A', [narrow.matches ? 'left-bottom' : 'right-top']: 'B' }
  const keep = four ? active : active === 'D' ? 'B' : active === 'C' ? 'A' : active
  const focus = SLOTS.find(slot => slots[slot] === keep) ?? 'left-top'
  return createSplit({ slots, focus, ...(previous ? { ratios: previous.ratios } : {}) })
}

// Only public sample paths appear in the fragment. The full trails live in
// this tab's session history. Neither representation contains document text.
function fragment(nav: ViewNavigation, four: boolean) {
  const params = new URLSearchParams()
  for (const id of ids.slice(0, four ? 4 : 2)) {
    const { files, index } = nav.trail(id)
    params.set(id, files[index]!)
  }
  params.set('active', nav.active)
  return '#' + params
}

function write(nav: ViewNavigation, state: SplitState, push: boolean) {
  // The gallery owns Back in the embedded example.
  if (!standalone) return
  const four = isGrid(state)
  const fileViews = { four, navigation: nav.snapshot() }
  const data = { ...history.state, fileViews }
  const url = fragment(nav, four)
  if (push) history.pushState(data, '', url)
  else history.replaceState(data, '', url)
}

function read(nav: ViewNavigation, previous: SplitState) {
  const params = new URLSearchParams(location.hash.slice(1))
  const four = params.has('C') || params.has('D')
  const visible = ids.slice(0, four ? 4 : 2)
  const active = params.get('active')
  if (!active || !visible.includes(active) || !visible.every(id => params.has(id))) return
  const stored = history.state?.fileViews
  if (stored?.four === four && stored.navigation?.active === active && nav.restore(stored.navigation)) {
    return layout(four, active, previous)
  }
  // A URL opened in a new tab starts with one entry per pane.
  const views = ids.map(id => ({ id, files: [params.get(id) ?? nav.trail(id).files[0]], index: 0 }))
  if (nav.restore({ version: 1, active, views })) return layout(four, active, previous)
}

export function usePaneNavigation(model: FileViews, closeDialog: () => void) {
  const nav = useMemo(() => new ViewNavigation(model, ids), [model])
  useSyncExternalStore(nav.subscribe, nav.snapshot)
  const [state, setState] = useState(() => layout(false, 'A'))
  const current = useRef(state)
  const frame = useRef(0)

  function update(next: SplitState) {
    current.current = next
    setState(next)
  }

  function focusEditor() {
    cancelAnimationFrame(frame.current)
    const id = nav.active
    frame.current = requestAnimationFrame(() => {
      if (id !== nav.active || document.querySelector('dialog[open]')) return
      document.querySelector<HTMLTextAreaElement>('[data-editor="' + id + '"] textarea')?.focus({ preventScroll: true })
    })
  }

  useLayoutEffect(() => {
    const resize = () => {
      if (!isGrid(current.current)) update(layout(false, nav.active, current.current))
    }
    const restore = () => {
      const next = read(nav, current.current)
      if (!next) return
      closeDialog()
      update(next)
      focusEditor()
    }
    const initial = standalone && read(nav, current.current)
    if (initial) update(initial)
    else nav.focus(activePane(current.current))
    write(nav, current.current, false)
    if (standalone) window.addEventListener('popstate', restore)
    narrow.addEventListener('change', resize)
    return () => {
      cancelAnimationFrame(frame.current)
      window.removeEventListener('popstate', restore)
      narrow.removeEventListener('change', resize)
    }
  }, [nav, closeDialog])

  function change(next: SplitState) {
    const switched = isGrid(current.current) !== isGrid(next)
    const focused = nav.focus(activePane(next))
    update(next)
    if (switched || focused) write(nav, next, switched)
  }

  function visit(id: string, action: 'open' | 'back' | 'forward', file?: string) {
    const slot = SLOTS.find(key => current.current.slots[key] === id)
    if (!slot) return
    const before = model.view(id).fileId
    if (action === 'open') nav.open(id, file!)
    else nav[action](id)
    const next = focusPane(current.current, slot)
    update(next)
    write(nav, next, before !== model.view(id).fileId)
    focusEditor()
  }

  return { nav, state, change, visit, setGrid: (four: boolean) => change(layout(four, nav.active, state)) }
}
