const notes = `# Release notes

Use this file to prepare a small release.
The first section is for readers. The
checklist at the end is for maintainers.

## What's new

- Open a file in two editors.
- Keep a different place in each one.
- Commit both views as one file.

## Editing

Choose a file in the sidebar to open it
in the active pane. You can also drag
a file directly into either editor.

To check how linked edits work, open
these notes on both sides. Change the
title, then scroll through the other view.

## Before publishing

1. Read the opening paragraph aloud.
2. Check each link in the guide.
3. Run the tests from a clean checkout.
4. Save the final copy in Git.

## Quick checks

- Does the first paragraph make sense?
- Can people follow the example?
- Are all the filenames correct?
- Will it still work with a keyboard?

## Useful commands

    pnpm install
    pnpm test
    pnpm demo

## After publishing

Keep a copy of the exact revision with
the release. It makes future changes
much easier to review.
`

export const sample = [
  { id: 'docs/notes.md', text: notes },
  { id: 'docs/setup.md', text: `# Local setup

Use Node.js 22.14 or newer and Git.

1. Clone with --recurse-submodules.
2. Run pnpm install.
3. Start the demo with pnpm demo.

The demo writes to a temporary Git
repository. It never writes to the
checkout that contains the source.
` },
  { id: 'docs/review.md', text: `# Review checklist

- [ ] Read the draft in both panes.
- [ ] Compare the opening and closing.
- [ ] Try a narrower editor width.
- [ ] Check the most recent commit.
` },
  { id: 'src/format.ts', text: `export function title(line: string) {
  return line.trim().toUpperCase()
}

export function preview(text: string) {
  const [first = ""] = text.split("\\n")
  return title(first.replace(/^# /, ""))
}
` },
  { id: 'src/theme.css', text: `:root {
  --paper: #ffffff;
  --ink: #1d2732;
  --accent: #2056a9;
}

article {
  color: var(--ink);
  background: var(--paper);
  line-height: 1.65;
}
` },
  { id: 'README.md', text: `# Handbook

A tiny collection of notes for writing
and reviewing a release.

Start with docs/notes.md. You can edit
any of the files in this example. Code
is displayed as text and never executed.
` },
]
