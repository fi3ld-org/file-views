import { createServer, type IncomingMessage } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FileHistory, HeadConflict } from '@fi3ld-org/git'
import { sample } from './sample.js'

const author = { name: 'Local editor', email: 'demo@example.com' }
const assets = new Map<string, readonly [string, string]>([
  ['/', ['../demo/index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/app.css', ['app.css', 'text/css']],
] as const)
const allowed = new Set(sample.map(file => file.id))
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{40}$/.test(id)

async function parse(request: IncomingMessage) {
  const buffers: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 512 * 1024) throw new RangeError()
    buffers.push(chunk)
  }
  const input = JSON.parse(Buffer.concat(buffers).toString())
  if (!input || !validId(input.base) || typeof input.message !== 'string' ||
      !input.message.trim() || input.message.length > 100 || /[\r\n\0]/.test(input.message) ||
      !Array.isArray(input.files) || input.files.length < 1 || input.files.length > allowed.size) {
    throw new RangeError()
  }
  const seen = new Set<string>()
  const changes = input.files.map((file: { id: string; text: string }) => {
    if (!file || !allowed.has(file.id) || seen.has(file.id) ||
        typeof file.text !== 'string' || file.text.length > 32_000) throw new RangeError()
    seen.add(file.id)
    return { path: file.id, content: file.text }
  })
  return { changes, expectedHead: input.base, message: input.message.trim() }
}

export async function start(port = 0) {
  const dir = await mkdtemp(join(tmpdir(), 'file-views-'))
  const cleanup = () => rm(dir, { recursive: true, force: true })
  try {
    const store = await FileHistory.init(join(dir, 'example.git'))
    await store.commit({
      branch: 'main', expectedHead: null, author, message: 'Start the handbook',
      changes: sample.map(file => ({ path: file.id, content: file.text })),
    })
    async function readFiles(at: string) {
      return Promise.all(sample.map(async ({ id }) => {
        const value = await store.read(at, id)
        if (!value) throw new Error('Missing sample file.')
        return { id, text: value.toString() }
      }))
    }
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
        if (req.method === 'GET' && path === '/api/project') {
          const base = (await store.head('main'))!
          return send(200, { base, files: await readFiles(base), history: await store.history(base) })
        }
        const match = /^\/api\/snapshot\/([0-9a-f]{40})$/.exec(path)
        if (req.method === 'GET' && match?.[1]) {
          const recent = await store.history((await store.head('main'))!)
          if (!recent.some(item => item.oid === match[1])) return send(404, { error: 'Unknown revision.' })
          return send(200, await readFiles(match[1]))
        }
        if (req.method !== 'POST' || path !== '/api/commit') return send(404, { error: 'Unknown route.' })
        if (req.headers.origin !== `http://${req.headers.host}` || req.headers['content-type'] !== 'application/json')
          return send(403, { error: 'Use the local editor.' })
        const input = await parse(req)
        const base = await store.commit({ ...input, branch: 'main', author })
        return send(200, { base, subject: input.message })
      } catch (error) {
        if (error instanceof HeadConflict) return send(409, { error:
          'Another tab saved first. Your edits are still here. Copy them before reloading.' })
        if (error instanceof RangeError || error instanceof SyntaxError)
          return send(400, { error: 'Check the commit message and keep each file under 32,000 characters.' })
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
