import { build } from 'esbuild'
import { existsSync } from 'node:fs'

for (const name of ['split', 'gestures', 'map', 'git']) {
  if (!existsSync(`demo/modules/${name}/src/index.ts`)) {
    throw new Error('Missing example modules. Run git submodule update --init first.')
  }
}

const shared = { bundle: true, format: 'esm', tsconfig: 'tsconfig.demo.json', target: 'es2022' }
await build({ ...shared, entryPoints: ['demo/server.ts'], platform: 'node', outfile: '.build/server.mjs' })
await build({
  ...shared, entryPoints: ['demo/main.tsx'], platform: 'browser', outfile: '.build/app.js',
  define: { 'process.env.NODE_ENV': '"production"' },
})
