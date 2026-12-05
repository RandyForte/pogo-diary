// Build-only Vite plugin: writes dist/sw.js from sw/sw.js with the precache list (every emitted file plus the
// public files, minus the Tesseract assets, which the worker caches on first use) and a version hash of their contents.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const walk = (dir: string, rel = ''): string[] =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name), `${rel}${e.name}/`) : e.name.startsWith('.') ? [] : [`${rel}${e.name}`],
      )
    : []

export function serviceWorker(): Plugin {
  let publicDir = ''
  return {
    name: 'pogo-diary-sw',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir
    },
    generateBundle(_options, bundle) {
      const hash = createHash('sha256')
      const emitted = Object.values(bundle).map((f) => {
        hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source)
        return f.fileName
      })
      const publicFiles = walk(publicDir).filter((f) => !f.startsWith('tesseract/'))
      for (const f of publicFiles) hash.update(f).update(fs.readFileSync(path.join(publicDir, f)))
      // '' = the app's own URL (/pogo-diary/), which serves index.html
      const precache = ['', ...emitted.filter((f) => f !== 'index.html'), ...publicFiles].sort()
      const tesseractVersion = JSON.parse(fs.readFileSync(path.resolve('node_modules/tesseract.js/package.json'), 'utf8')).version

      const template = fs.readFileSync(path.resolve(__dirname, 'sw.js'), 'utf8')
      const source = template
        .replace("/*__VERSION__*/ 'dev'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('/*__PRECACHE__*/ []', JSON.stringify(precache))
        .replace("/*__TESSERACT_VERSION__*/ 'dev'", JSON.stringify(tesseractVersion))
      if (source.includes('/*__')) this.error('sw.js placeholders were not all replaced')
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}
