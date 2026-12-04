// Copy Tesseract's worker, WASM core and English language data into public/tesseract/ so the app serves them
// itself (no CDN requests, works under the GitHub Pages base path). Runs before `dev` and `build`.
// Plain .mjs (not .ts) so it runs on any Node version in CI.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nm = (...p) => path.join(root, 'node_modules', ...p)
const out = path.join(root, 'public', 'tesseract')

// The app uses OEM 1 (LSTM only), so Tesseract picks one of the *-lstm cores depending on the browser's SIMD support
const files = [
  [nm('tesseract.js', 'dist', 'worker.min.js'), 'worker.min.js'],
  [nm('tesseract.js-core', 'tesseract-core-relaxedsimd-lstm.wasm.js'), 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  [nm('tesseract.js-core', 'tesseract-core-simd-lstm.wasm.js'), 'core/tesseract-core-simd-lstm.wasm.js'],
  [nm('tesseract.js-core', 'tesseract-core-lstm.wasm.js'), 'core/tesseract-core-lstm.wasm.js'],
  // Same file the CDN serves for LSTM-only mode
  [nm('@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'), 'lang/eng.traineddata.gz'],
]

for (const [from, to] of files) {
  const dest = path.join(out, to)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(from, dest)
}
console.log(`Copied ${files.length} Tesseract assets to public/tesseract/`)
