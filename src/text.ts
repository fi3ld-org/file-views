/** Offsets count UTF-16 code units, as in a native textarea. The end is exclusive. */
export type Edit = Readonly<{ from: number; to: number; insert: string }>
export type Selection = Readonly<{ anchor: number; head: number }>

export function offset(value: number, length: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > length) {
    throw new RangeError('Position outside the file.')
  }
  return value
}

/**
 * Describe one replacement from a whole-value input. An end hint distinguishes
 * inserting at the start of "aaa" from appending another "a". Pass the explicit
 * edit to replace() instead when your editor already knows the changed range.
 */
export function textChange(before: string, after: string, endHint = after.length): Edit {
  offset(endHint, after.length)
  let from = 0
  let to = before.length
  let end = after.length
  while (end > endHint && to && before[to - 1] === after[end - 1]) {
    to--
    end--
  }
  while (from < to && from < end && before[from] === after[from]) from++
  while (from < end && from < to && before[to - 1] === after[end - 1]) {
    to--
    end--
  }
  return { from, to, insert: after.slice(from, end) }
}

// A selection sticks to the characters it encloses. Typing at either boundary
// leaves the newly inserted text outside it. A lone caret follows an insertion.
function move(index: number, edit: Edit, right: boolean) {
  const { from, to, insert } = edit
  if (index < from) return index
  if (index > to) return index + insert.length - (to - from)
  if (from !== to && index === from) return from
  if (from !== to && index === to) return from + insert.length
  return from + (right ? insert.length : 0)
}

export function mapSelection({ anchor, head }: Selection, edit: Edit): Selection {
  const start = move(Math.min(anchor, head), edit, true)
  const end = Math.max(start, move(Math.max(anchor, head), edit, anchor === head))
  return anchor > head ? { anchor: end, head: start } : { anchor: start, head: end }
}
