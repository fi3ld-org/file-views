import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FileViews } from '@fi3ld-org/file-views'
import { ViewNavigation } from '@fi3ld-org/file-views/navigation'

function session(limit) {
  const model = new FileViews(['a', 'b', 'c', '__proto__'].map(id => ({ id, text: 'Private draft of ' + id })))
  model.open('left', 'a')
  model.open('right', 'a')
  const nav = new ViewNavigation(model, ['left', 'right'], { limit })
  return { nav, model }
}

test('back and forward preserve a hidden selection through edits in the other pane', () => {
  const { model, nav } = session()
  model.position('right', { anchor: 13, head: 8, scrollTop: 140 })
  nav.open('right', 'b')
  model.replace('left', { from: 0, to: 0, insert: 'new ' })
  const before = model.view('left')
  assert.ok(nav.back('right'))
  const { anchor, head, scrollTop } = model.view('right')
  assert.deepEqual([anchor, head, scrollTop], [17, 12, 140])
  assert.equal(model.view('left'), before)
  assert.ok(nav.forward('right'))
  assert.equal(model.view('right').fileId, 'b')
  assert.equal(model.file('a').dirty, true)
})

test('opening a new file prunes only the active trail, and no-op visits keep forward', () => {
  const { nav } = session()
  const changes = []
  const stop = nav.subscribe(change => changes.push(change))
  assert.equal(nav.back('left'), false)
  assert.equal(nav.forward('right'), false)
  nav.open('left', 'b')
  nav.open('right', 'c')
  nav.back('right')
  nav.back('left')
  assert.equal(nav.open('left', 'a'), false)
  assert.equal(nav.canForward('left'), true)
  nav.open('left', 'c')
  assert.equal(nav.canForward('left'), false)
  assert.equal(nav.canForward('right'), true)
  assert.equal(nav.open('right', 'a'), true)
  assert.equal(nav.active, 'right')
  assert.equal(nav.focus('right'), false)
  stop()
  nav.forward('right')
  assert.deepEqual(changes, ['visit', 'visit', 'visit', 'visit', 'visit', 'focus'])
})

test('bound trails without breaking repeated visits or opaque IDs', () => {
  const { nav } = session(3)
  for (const id of ['b', '__proto__', 'b', 'c']) nav.open('left', id)
  assert.deepEqual(nav.trail('left').files, ['__proto__', 'b', 'c'])
  assert.ok(nav.back('left'))
  assert.ok(nav.back('left'))
  assert.equal(nav.back('left'), false)
  const one = session(1).nav
  one.open('left', 'c')
  assert.deepEqual(one.trail('left').files, ['c'])
  assert.equal(one.back('left'), false)
})

test('snapshots are immutable, serializable, content free and independent of later edits', () => {
  const { model, nav } = session()
  nav.open('left', 'b')
  nav.open('right', 'c')
  nav.back('right')
  const snapshot = nav.snapshot()
  assert.throws(() => snapshot.views[0].files.push('c'))
  const json = JSON.stringify(snapshot)
  assert.doesNotMatch(json, /Private|draft|anchor|scroll|text/)
  nav.open('right', 'b')
  nav.open('left', 'c')
  model.setText('left', 'latest edit')
  const notifications = []
  model.subscribe(() => notifications.push([model.view('left').fileId, model.view('right').fileId, nav.active]))
  const changes = []
  nav.subscribe(change => changes.push(change))
  const parsed = JSON.parse(json)
  assert.equal(nav.restore(parsed), true)
  parsed.views[1].files.push('c')
  assert.deepEqual(nav.snapshot(), snapshot)
  assert.deepEqual(notifications, [['b', 'a', 'right']])
  assert.deepEqual(changes, ['restore'])
  assert.equal(nav.forward('right'), true)
  assert.equal(model.file(model.view('right').fileId).text, 'latest edit')
})

test('invalid input, including stale forward destinations, cannot partly change a session', () => {
  const { model, nav } = session(2)
  const before = nav.snapshot()
  const count = model.version()
  const first = { id: 'left', files: ['c'], index: 0 }
  const last = { id: 'right', files: ['b'], index: 0 }
  const bad = [null, {}, false, { version: 5 }, { active: 'ghost' }, { views: [first] }, { views: [first, first] }]
  for (const other of [null, { id: 'unknown' }, { files: ['a', 'missing'] }, { files: ['b', 'b'] },
    { files: ['b', 'c', 'a'] }, { files: [] }, { files: [42] }, { index: -1 }, { index: 1 }, { index: 0.1 }]) {
    bad.push({ views: [first, other && { ...last, ...other }] })
  }
  for (const item of bad) {
    const input = item && Object.keys(item).length ? { ...before, ...item } : item
    assert.equal(nav.restore(input), false)
  }
  assert.throws(() => model.openMany([{ viewId: 'left', fileId: 'c' }, { viewId: 'right', fileId: 'x' }]))
  assert.throws(() => model.openMany([{ viewId: 'left', fileId: 'c' }, { viewId: 'left', fileId: 'a' }]))
  assert.throws(() => nav.focus('missing'))
  assert.throws(() => nav.open('right', 'unregistered'))
  assert.equal(nav.snapshot(), before)
  assert.equal(model.version(), count)
  for (const ids of [[], ['left', 'left'], ['absent']]) assert.throws(() => new ViewNavigation(model, ids))
  for (const limit of [0, -2, Infinity, 4.5]) assert.throws(() => session(limit))
})
