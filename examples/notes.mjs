import { FileViews } from '@fi3ld-org/file-views'
import assert from 'node:assert/strict'

const files = new FileViews([{ id: 'notes.md', text: 'May release' }])
files.open('a', 'notes.md')
files.open('b', 'notes.md')
files.position('b', { anchor: 4, head: 11, scrollTop: 120 })

files.replace('a', { from: 0, to: 3, insert: 'June' })
const { anchor, head, scrollTop } = files.view('b')
assert.equal(files.file('notes.md').text.slice(anchor, head), 'release')
assert.equal(scrollTop, 120)
console.log(files.file('notes.md').text) // June release

const saving = files.save(async changes => {
  assert.deepEqual(changes, [{ id: 'notes.md', text: 'June release' }])
  return changes[0].text
})
files.setText('b', 'June release notes')
assert.equal(await saving, 'June release')
assert.equal(files.file('notes.md').dirty, true)
console.log('Still to save:', files.file('notes.md').text)
