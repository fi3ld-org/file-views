# File Views

[![@fi3ld-org/file-views on npm](https://img.shields.io/npm/v/@fi3ld-org/file-views)](https://www.npmjs.com/package/@fi3ld-org/file-views)

Open a long file twice. Write the introduction on the left and keep the checklist visible on the right. **Edits appear in both panes. Scrolling and selecting text stay local to each pane.** Saving writes one copy of the file.

File Views is a small TypeScript library for plain text editors. It has no runtime dependencies. The example combines two or four resizable editors, a visual file map, drag and drop, and Git branches.

[Try the split editor in your browser](https://diciminuti.github.io/#file-views) · The hosted demo keeps edits and branches in memory until you reload.

[![Two ordinary text editors showing the opening of docs/notes.md on the left and its checklist on the right.](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/preview.png)](https://diciminuti.github.io/#file-views)

<details>
<summary>Watch a file move into the right pane, an edit appear in both panes and one file get committed</summary>

![The user drags setup.md to the right and goes back to notes.md, scrolls the right editor, edits the heading in the left and commits once.](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/linked.gif)

</details>

## Install

```sh
pnpm add @fi3ld-org/file-views
```

With npm, run `npm install @fi3ld-org/file-views`. Use Node.js 22.14 or newer.

## Use the library on its own

A **file ID** names the shared text. A **view ID** names one editor. Use a different view ID for every simultaneous editor, even if they all show the same file.

```js
import { FileViews } from '@fi3ld-org/file-views'

const files = new FileViews([{ id: 'notes.md', text: 'May release' }])
files.open('left', 'notes.md')
files.open('right', 'notes.md')

// The right editor selects "release".
files.position('right', { anchor: 4, head: 11, scrollTop: 120 })
files.replace('left', { from: 0, to: 3, insert: 'June' })

const { anchor, head, scrollTop } = files.view('right')
const { text } = files.file('notes.md')
console.log(text)                     // June release
console.log(text.slice(anchor, head)) // release
console.log(anchor, head, scrollTop)  // 5 12 120
```

## Give each pane a Back button

Open a reference in the right pane, then go back to your notes. The left pane stays where you left it. The optional `/navigation` entry point handles file visits. The main entry point still works on its own.

```js
import { FileViews } from '@fi3ld-org/file-views'
import { ViewNavigation } from '@fi3ld-org/file-views/navigation'

const files = new FileViews([
  { id: 'notes', text: 'Keep this selection' },
  { id: 'reference', text: 'Chapter 2' },
])
files.open('left', 'notes')
files.open('right', 'notes')
files.position('right', { anchor: 5, head: 9 })

const nav = new ViewNavigation(files, ['left', 'right'])
nav.open('right', 'reference')
const checkpoint = nav.snapshot()

nav.back('right')
console.log(files.view('right').anchor)  // 5
console.log(nav.canForward('right'))    // true
nav.restore(checkpoint)
console.log(files.view('right').fileId) // reference
console.log(nav.active)                 // right
```

- Use `nav.open`, `back`, `forward` and `focus` for the registered panes. Keep editing and saving through `files`. Create a fresh controller if you add or close panes.
- `nav.trail(id)` contains the visited file IDs and current index. A new destination after Back replaces only that pane’s forward path. The default limit is 50 entries per pane. Pass `{ limit: 20 }` as a third constructor argument to change it.
- `nav.snapshot()` stores IDs, indices, the active pane and a format version. Text, selections and scroll positions stay in the model. `nav.restore(value)` returns false for invalid or stale destinations and leaves every pane untouched. Restoring is navigation, so later edits remain intact.
- `nav.subscribe(listener)` reports `visit`, `focus` and `restore`. Use the returned function to unsubscribe. Typing and scrolling never add visits.

[Try browser navigation in a standalone editor](https://diciminuti.github.io/try/file-views/). Open another file in each pane, then use your browser’s Back and Forward buttons. The [example adapter](https://github.com/fi3ld-org/file-views/blob/main/demo/navigation.ts) saves the trails and layout in session history. Its shareable URL includes only the visible public sample paths and active pane. Opening a link elsewhere starts a fresh session. Use opaque IDs if your filenames are sensitive.

[![The right editor has returned to the notes while the left one stays on review.md. Each header has its own navigation arrows.](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/navigation.png)](https://diciminuti.github.io/try/file-views/)

## What happens if you type during a save?

`save(write)` passes your writer an immutable snapshot of the changed files. If the writer succeeds, only that snapshot becomes the saved baseline. Any newer edits stay in the editor.

```js
// Continue the previous example. Replace the callback with your storage adapter.
const saving = files.save(async changes => changes)
files.setText('right', 'June release notes')

console.log(await saving)                  // [{ id: 'notes.md', text: 'June release' }]
console.log(files.file('notes.md').dirty)  // true
```

If the writer rejects, the error reaches the caller and the previous baseline stays intact. A second simultaneous save rejects. When nothing changed, the promise resolves to `undefined` without calling the writer. Use a transactional writer for multi-file saves. The [example server](https://github.com/fi3ld-org/file-views/blob/main/demo/server.ts) compares the original revision with the Git branch tip, so two tabs cannot silently overwrite one another.

## Connect an editor

| Method | What it owns |
| --- | --- |
| `add(fileId, text)`, `file(fileId)` | Register a saved file and read its immutable `{ id, text, dirty }` snapshot. IDs are opaque strings. |
| `open(viewId, fileId)`, `view(viewId)` | Open or switch files. Each view remembers its last position in every file it has visited. |
| `openMany([{ viewId, fileId }])` | Validate a group of distinct views and their files, then open them in one notification. |
| `position(viewId, patch)` | Update any of `anchor`, `head`, `scrollTop` or `scrollLeft`. A reversed selection has `anchor > head`. |
| `replace(viewId, { from, to, insert }, selection?)` | Apply one precise range edit and adjust the other selections, including those in temporarily hidden files. |
| `setText(viewId, value, selection?)` | Infer one replacement from a whole input value. Supply the resulting selection to disambiguate repeated characters. |
| `close(viewId)` | Forget that view’s positions. The file and unsaved changes remain available. |
| `subscribe(listener)`, `version()` | Subscribe to synchronous updates and read a change counter. The subscription returns a cleanup function. |
| `dirty`, `saving`, `save(write)` | Check for pending changes, inspect save status and submit a snapshot to your writer. |

Offsets use UTF-16 code units and the end of each range is exclusive. A caret follows an insertion at its position. A selection excludes text inserted exactly at its boundaries. Scroll offsets are pixels. Reflow or a change in line height may change the visible paragraph.

The [React example](https://github.com/fi3ld-org/file-views/blob/main/demo/Editor.tsx) connects two or four native textareas. Your own components can subscribe with `useSyncExternalStore(files.subscribe, files.version)` or use the library directly from JavaScript.

## How the example fits together

| Interaction | Implementation |
| --- | --- |
| Browse the same files in two ways | [Map](https://github.com/fi3ld-org/map) supplies visible rows for the [sidebar](https://github.com/fi3ld-org/file-views/blob/main/demo/Explorer.tsx) and positions and connections for the [visual map](https://github.com/fi3ld-org/file-views/blob/main/demo/FileMap.tsx). |
| Drag a file or cancel with Escape | [Gestures](https://github.com/fi3ld-org/gestures) handles the pointer. The tree opens a file only after a successful drop. |
| Resize a pane or switch between two and four editors | [Split](https://github.com/fi3ld-org/split) manages the [pane layout](https://github.com/fi3ld-org/file-views/blob/main/demo/main.tsx). The same view IDs survive the layout change. |
| Edit or switch files | [File Views](https://github.com/fi3ld-org/file-views/blob/main/src/index.ts) stores the text once and tracks [selections](https://github.com/fi3ld-org/file-views/blob/main/src/text.ts) separately. |
| Create branches, commit and read earlier revisions | [Git file history](https://github.com/fi3ld-org/git) writes the [server’s temporary repository](https://github.com/fi3ld-org/file-views/blob/main/demo/server.ts). |

## When to use it

This is for a small collection of plain text files in one JavaScript process. It keeps file contents and saved baselines in memory for the lifetime of the instance. It provides no collaboration protocol, undo stack or rich text model. For an editor with its own document model, use that editor’s native change and selection APIs. If all you need is a divider, start with Split.

## Run the demo locally

Use Node.js 22.14+, pnpm 10.24.0 and Git 2.30+. The four companion projects are pinned Git submodules used only by the demo.

```sh
git clone --recurse-submodules https://github.com/fi3ld-org/file-views.git
cd file-views
pnpm install
pnpm demo
```

Open [the local editor](http://127.0.0.1:4180/). If you already cloned without submodules, run `git submodule update --init` in the checkout.

1. Scroll the right pane to the top. Change the title in the left pane. Both titles update.
2. Select a word on the right. Insert text before it on the left. Return to the right pane with the keyboard. The selection still covers that word.
3. Drag **setup.md** onto the right pane, or focus that pane and click the filename. Click the back arrow in that pane to return to your place in **notes.md**. Press Escape during a drag to cancel.
4. Choose **4 panes**. Click the bottom right editor, open **Map** and choose **review.md**. Return to **2 panes** and back to see that your draft is still there.
5. Click **main**, give your new branch a name and choose **Create branch**. Your edits follow you. Use **Commit** to save them, then select **main** to see the original. **History** shows revisions on the active branch.

[Four panes](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/grid.png) · [File map](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/map.png) · [Creating a branch](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/branches.png)

The demo uses a temporary Git repository on your computer. A reload opens `main` and keeps committed branches. It discards uncommitted changes. Stopping the demo server removes the repository. Use sample text only. [Phone layout](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/mobile.png) · [Commit history](https://raw.githubusercontent.com/fi3ld-org/file-views/main/docs/history.png)

To try the library in a terminal, run `pnpm build && node examples/notes.mjs`.

<details>
<summary>Install a local build in another project</summary>

After installing dependencies in the clone, run `pnpm pack`. In a project next to `file-views/`, install the archive with either package manager.

```sh
pnpm add ../file-views/fi3ld-org-file-views-0.2.0.tgz
# or
npm install ../file-views/fi3ld-org-file-views-0.2.0.tgz
```

</details>

## Verify

```sh
pnpm test                         # Core only
pnpm check                        # Type-check the library and connected demo
pnpm exec playwright install chromium
pnpm test:browser                 # Desktop, mobile, Git conflicts and automated accessibility checks
pnpm screenshot                   # Refresh the PNGs while testing
pnpm motion                       # Record the interaction from the local demo
```

The [unit tests](https://github.com/fi3ld-org/file-views/blob/main/test/views.test.mjs) cover selection boundaries, repeated text, switching files and edits during saves. The [browser checks](https://github.com/fi3ld-org/file-views/blob/main/test/browser.mjs) exercise linked editors and two tabs saving against the same revision. The [workspace tests](https://github.com/fi3ld-org/file-views/blob/main/test/workspace.mjs) cover layout changes, map navigation and isolation between branches.

[MIT license](https://github.com/fi3ld-org/file-views/blob/main/LICENSE)
