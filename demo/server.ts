import { createServer, type IncomingMessage } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FileHistory, HeadConflict } from '@fi3ld-org/git'
import { editorApi, RequestError } from './repository.js'
import { sample } from './sample.js'

const author = { name: 'Local editor', email: 'demo@example.com' }
const assets = new Map<string, readonly [string, string]>([
  ['/', ['../demo/index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/app.css', ['app.css', 'text/css']],
] as const)
const allowed = new Set(sample.map(file => file.id))

async function parse(request: IncomingMessage) {
  const buffers: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 512 * 1024) throw new RangeError()
    buffers.push(chunk)
  }
  return JSON.parse(Buffer.concat(buffers).toString()) as unknown
}

export async function start(port = 0) {
  const dir = await mkdtemp(join(tmpdir(), 'file-views-'))
  const cleanup = () => rm(dir, { recursive: true, force: true })
  try {
    const store = await FileHistory.init(join(dir, 'example.git'))
    const base = await store.commit({
      branch: 'main', expectedHead: null, author, message: 'Start the handbook',
      changes: sample.map(file => ({ path: file.id, content: file.text })),
    })
    const notes = sample.find(file => file.id === 'docs/notes.md')!
    await store.branch('draft', base)
    await store.commit({
      branch: 'draft', expectedHead: base, author, message: 'Draft a new introduction',
      changes: [{ path: notes.id, content: notes.text.replace('# Release notes', '# Draft release notes') }],
    })
    const api = editorApi({
      branches: () => store.branches(),
      history: at => store.history(at),
      files: at => Promise.all(sample.map(async ({ id }) => {
        const value = await store.read(at, id)
        if (!value) throw new Error('Missing sample file.')
        return { id, text: value.toString() }
      })),
      async fork(name, from) { await store.branch(name, from) },
      commit: ({ branch, base, message, files }) => store.commit({
        branch, expectedHead: base, author, message,
        changes: files.map(file => ({ path: file.id, content: file.text })),
      }),
    }, allowed)
    const server = createServer(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Security-Policy',
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
      res.setHeader('X-Content-Type-Options', 'nosniff')
      function send(status: number, data: unknown) {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(data))
      }
      const address = server.address()
      if (!address || typeof address === 'string' || req.headers.host !== `127.0.0.1:${address.port}`) {
        return send(403, { error: 'Use the local demo address.' })
      }
      try {
        const path = req.url ?? ''
        const asset = assets.get(path)
        if (req.method === 'GET' && asset) {
          const content = await readFile(new URL(asset[0], import.meta.url))
          res.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' })
          return res.end(content)
        }
        if (req.method === 'GET' && path.startsWith('/api/')) return send(200, await api(path))
        if (req.method !== 'POST' || !['/api/commit', '/api/branch'].includes(path))
          return send(404, { error: 'Unknown route.' })
        if (req.headers.origin !== `http://${req.headers.host}` || req.headers['content-type'] !== 'application/json')
          return send(403, { error: 'Use the local editor.' })
        return send(200, await api(path, await parse(req)))
      } catch (error) {
        if (error instanceof RequestError) return send(error.status, { error: error.message })
        if (error instanceof HeadConflict) return send(409, { error:
          'Another tab saved first. Your edits are still here. Try a new branch.' })
        if (error instanceof RangeError || error instanceof SyntaxError)
          return send(400, { error: 'Check the request size and format.' })
        return send(500, { error: 'The local Git store could not complete the request.' })
      }
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', resolve)
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No local port.')
    return {
      url: `http://127.0.0.1:${address.port}`,
      async close() {
        await new Promise<void>(resolve => server.close(() => resolve()))
        await cleanup()
      },
    }
  } catch (error) {
    await cleanup()
    throw error
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const app = await start(Number(process.env.PORT ?? 4180))
  console.log(`File Views → ${app.url}\nTemporary Git history is removed when this server stops.`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void app.close() })
}
