// The handbook has a single level of folders. Keep the same reading order
// in the sidebar and the visual map.
export function fileTree(paths: string[], root: string | null = null) {
  const items = paths.map(id => ({ id, parentId: id.includes('/') ? id.split('/')[0]! : root }))
  const folders = [...new Set(items.flatMap(item => item.parentId && item.parentId !== root ? [item.parentId] : []))]
  return [
    ...root ? [{ id: root, parentId: null }] : [],
    ...folders.map(id => ({ id, parentId: root })),
    ...items,
  ]
}
