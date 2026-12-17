const paths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  forward: 'M4 12h16m-7-7 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  map: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3m3-6h-3v12h3',
  two: 'M3 4h18v16H3zM12 4v16',
  grid: 'M3 4h18v16H3zM12 4v16M3 12h18',
  split: 'M12 4v16M4 4h16v16H4zM8 9v6M16 9v6',
  folder: 'M3 19V5h7l2 3h9v11z',
  open: 'M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h4',
  code: 'm7 8-4 4 4 4m10-8 4 4-4 4m-4-11-2 14',
  chevron: 'm10 6 6 6-6 6',
  history: 'M4 3v6h6M4 9a9 9 0 1 1 0 7m8-9v5l3 2',
  branch: 'M6 4v11m0 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 0c0-6 12 0 12-6m0 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z',
  commit: 'M2 12h5m10 0h5M7 12a5 5 0 1 1 10 0 5 5 0 0 1-10 0Z',
  right: 'M4 5h16v14H4zM13 5v14m-6-7h9m-3-3 3 3-3 3',
  link: 'M9 15l6-6m-4-2 2-2a5 5 0 0 1 7 7l-3 3m-4 2-2 2a5 5 0 0 1-7-7l3-3',
  close: 'M6 6l12 12M6 18 18 6',
  menu: 'M4 4h16v16H4zM10 4v16',
  check: 'm4 12 5 5 11-11',
}
export function Icon({ name, size = 17 }: { name: keyof typeof paths; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
    strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]}/>
  </svg>
}
