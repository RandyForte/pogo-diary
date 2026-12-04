// Run the app's OCR pipeline on each fixture and save the recognized words as <name>.ocr.json,
// so parsing tests don't need to run Tesseract.
// Run: node scripts/dump-ocr.ts [outDir]   (default: fixtures/)
import fs from 'node:fs'
import path from 'node:path'
import { createWorker, PSM } from 'tesseract.js'
import { prepareForOcr } from '../src/preprocess.ts'
import { flattenWords } from '../src/ocrUtils.ts'
import { FIXTURES, listFixtures, decode, encode } from './imageio.ts'

const outDir = path.resolve(process.argv[2] ?? FIXTURES)
const worker = await createWorker('eng', 1, { cachePath: process.env.TESS_CACHE ?? '.tesseract-cache' })
// Keep in step with App.tsx
await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })

for (const { name, file } of listFixtures()) {
  const prepared = prepareForOcr(decode(file))
  const { data } = await worker.recognize(encode(prepared), {}, { text: true, blocks: true })
  const out = {
    source: path.basename(file),
    width: prepared.width,
    height: prepared.height,
    text: data.text,
    words: flattenWords(data.blocks),
  }
  fs.writeFileSync(path.join(outDir, `${name}.ocr.json`), JSON.stringify(out, null, 1) + '\n')
  console.log(`${name}: ${out.words.length} words`)
}
await worker.terminate()
