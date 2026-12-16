import assert from 'node:assert/strict'
import test from 'node:test'
import { FileViews, mapSelection, textChange } from '../dist/index.js'

function pair() {
  const files = new FileViews([{ id: 'notes', text: 'one two three' }, { id: 'readme', text: 'start' }])
  files.open('left', 'notes')
  files.open('right', 'notes')
  return files
}
const select = (anchor, head = anchor) => ({ anchor, head })

test('different views read one immutable document and own two positions', () => {
  const files = pair()
  const file = files.file('notes')
  files.position('right', { scrollTop: 290.5, scrollLeft: 10, ...select(7, 4) })
  assert.equal(files.view('left').scrollTop, 0)
  assert.equal(files.file('notes'), file)
  assert.throws(() => files.view('right').anchor = 3, TypeError)
  assert.throws(() => file.text = '', TypeError)
  files.replace('left', { from: 0, to: 3, insert: 'first' })
  assert.equal(files.file(files.view('right').fileId).text, 'first two three')
  assert.deepEqual(files.view('right'), {
    id: 'right', fileId: 'notes', scrollTop: 290.5, scrollLeft: 10, ...select(9, 6),
  })
  assert.equal(files.view('left').head, 5)
  assert.equal(file.text, 'one two three')
})

test('switch back after an edit and find the same selected word', () => {
  const files = pair()
  files.position('right', { ...select(4, 7), scrollTop: 130 })
  files.open('right', 'readme')
  files.replace('left', { from: 0, to: 0, insert: 'zero ' })
  assert.equal(files.view('right').head, 0)
  const { anchor, head, scrollTop } = files.open('right', 'notes')
  assert.equal(files.file('notes').text.slice(anchor, head), 'two')
  assert.equal(scrollTop, 130)
  assert.equal(files.open('right', 'notes'), files.view('right'))
})

test('closing the last view preserves unsaved text but removes its position', () => {
  const files = pair()
  files.setText('left', 'draft')
  files.close('left')
  files.close('right')
  files.close('right')
  assert.throws(() => files.view('left'), RangeError)
  assert.equal(files.open('left', 'notes').anchor, 0)
  assert.equal(files.file('notes').text, 'draft')
  assert.equal(files.dirty, true)
  files.setText('left', 'one two three')
  assert.equal(files.dirty, false)
})

test('a selection follows original characters at both insertion boundaries', () => {
  const insertAt = from => ({ from, to: from, insert: 'XY' })
  assert.deepEqual(mapSelection(select(2, 4), insertAt(2)), select(4, 6))
  assert.deepEqual(mapSelection(select(4, 2), insertAt(4)), select(4, 2))
  assert.deepEqual(mapSelection(select(4), insertAt(4)), select(6))
  assert.deepEqual(mapSelection(select(4, 2), { from: 0, to: 6, insert: '' }), select(0))
  assert.deepEqual(mapSelection(select(3, 5), { from: 2, to: 4, insert: 'Z' }), select(3, 4))
})

test('honors a caret hint in repeated text, including UTF-16 offsets', () => {
  const files = pair()
  files.setText('left', 'aaa')
  files.position('right', select(1))
  files.setText('left', 'aaaa', select(1))
  assert.equal(files.view('right').head, 2)
  files.setText('left', '💡aaaa', select(2))
  assert.equal(files.view('right').head, 4)
  assert.deepEqual(textChange('aaa', 'aa', 0), { from: 0, to: 1, insert: '' })
})

test('small exhaustive replacements reconstruct the new value and keep all offsets valid', () => {
  const values = ['', 'a', 'aa', 'ab', 'aba', 'bbb', 'π', '🚆a', 'a\nb']
  for (const before of values) for (const after of values) {
    for (let hint = 0; hint <= after.length; hint++) {
      const edit = textChange(before, after, hint)
      assert.equal(before.slice(0, edit.from) + edit.insert + before.slice(edit.to), after)
      for (let i = 0; i <= before.length; i++) for (let j = 0; j <= before.length; j++) {
        const { anchor, head } = mapSelection(select(i, j), edit)
        assert.ok(Math.min(anchor, head) >= 0 && Math.max(anchor, head) <= after.length)
        assert.ok(i === j ? anchor === head : i < j ? anchor <= head : anchor >= head)
      }
    }
  }
})

test('save one entry per edited file and only acknowledge the snapshot that was written', async () => {
  const files = pair()
  files.setText('left', 'v1')
  let resolve
  const writing = files.save(changes => {
    assert.deepEqual(changes, [{ id: 'notes', text: 'v1' }])
    assert.throws(() => changes[0].text = 'tampered', TypeError)
    assert.throws(() => changes.push({}), TypeError)
    return new Promise(done => { resolve = done })
  })
  assert.equal(files.saving, true)
  await assert.rejects(files.save(() => {}), /already in progress/)
  files.setText('right', 'v2')
  files.open('right', 'readme')
  files.setText('right', 'heading')
  resolve('revision-1')
  assert.equal(await writing, 'revision-1')
  assert.equal(files.saving, false)
  assert.equal(files.file('notes').dirty, true)
  assert.equal(files.file('readme').dirty, true)
  assert.equal(files.file('notes').text, 'v2')
  const result = await files.save(values => values)
  assert.deepEqual(result, [{ id: 'notes', text: 'v2' }, { id: 'readme', text: 'heading' }])
  assert.equal(files.dirty, false)
  assert.equal(await files.save(() => assert.fail('nothing to save')), undefined)
})

test('undo during an in-flight save marks the previous value dirty after success', async () => {
  const files = pair()
  files.setText('left', 'new')
  const saving = files.save(() => Promise.resolve())
  files.setText('right', 'one two three')
  assert.equal(files.dirty, false)
  await saving
  assert.equal(files.dirty, true)
  files.setText('left', 'new')
  assert.equal(files.dirty, false)
})

test('a failed writer never clears pending changes and can be retried', async () => {
  const files = pair()
  files.setText('left', 'new')
  await assert.rejects(files.save(async () => { throw new Error('conflict') }), /conflict/)
  assert.equal(files.dirty, true)
  assert.equal(files.saving, false)
  assert.equal(await files.save(changes => changes[0].text), 'new')
  assert.equal(files.dirty, false)
})

test('notify once per change, with stable references for untouched views', () => {
  const files = pair()
  const initial = files.version()
  const events = []
  const unsubscribe = files.subscribe(() => events.push(files.version()))
  const right = files.view('right')
  files.position('left', { scrollTop: 50 })
  files.position('left', { scrollTop: 50 })
  files.open('left', 'notes')
  assert.equal(files.view('right'), right)
  files.setText('left', 'two')
  unsubscribe()
  files.close('left')
  assert.deepEqual(events, [initial + 1, initial + 2])
})

test('reject invalid IDs, offsets, scroll positions and replacements before changing data', () => {
  const files = pair()
  const revision = files.version()
  for (const change of [
    () => files.open('left', 'unknown'), () => files.open(' ', 'notes'),
    () => files.add('notes', 'duplicate'), () => files.add('new', 1),
    () => files.position('right', { head: 99 }), () => files.position('left', { scrollLeft: -1 }),
    () => files.position('right', { scrollTop: NaN }), () => files.setText('right', 'x', select(3)),
    () => files.replace('left', { from: 3, to: 1, insert: '' }),
    () => files.replace('left', { from: 0, to: 2, insert: '' }, select(20)),
    () => files.replace('left', { from: 0.1, to: 2, insert: '' }),
  ]) assert.throws(change)
  assert.equal(files.version(), revision)
  assert.equal(files.file('notes').text, 'one two three')
  files.add('__proto__', 'safe')
  assert.equal(files.open('left', '__proto__').fileId, '__proto__')
})
