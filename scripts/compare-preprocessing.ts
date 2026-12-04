// Compare OCR preprocessing pipelines across fixtures/*.{png,jpg} against their expected.json.
// Run: node scripts/compare-preprocessing.ts   (Node 23+ runs TypeScript directly)
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import jpeg from 'jpeg-js'
import { createWorker, PSM } from 'tesseract.js'
import {
  type RgbaImage,
  grayscale,
  minChannel,
  threshold,
  adaptiveThreshold,
  scale,
  fitWidth,
} from '../src/preprocess.ts'

const FIXTURES = path.resolve(import.meta.dirname, '../fixtures')

const pipelines: Record<string, (img: RgbaImage) => RgbaImage> = {
  none: (i) => i,
  gray: grayscale,
  'gray+otsu': (i) => threshold(grayscale(i)),
  minch: minChannel,
  'minch+otsu': (i) => threshold(minChannel(i)),
  'minch+adaptive': (i) => adaptiveThreshold(minChannel(i)),
  'half+minch': (i) => minChannel(scale(i, 0.5)),
  'double+minch': (i) => minChannel(scale(i, 2)),
  'fit500+minch': (i) => minChannel(fitWidth(i, 500)),
  'fit640+minch': (i) => minChannel(fitWidth(i, 640)),
  'fit800+minch': (i) => minChannel(fitWidth(i, 800)),
  'fit640+none': (i) => fitWidth(i, 640),
  'fit640+minch+otsu': (i) => threshold(minChannel(fitWidth(i, 640))),
}
const psms = { auto: PSM.AUTO, sparse: PSM.SPARSE_TEXT }

const decode = (file: string): RgbaImage => {
  const buf = fs.readFileSync(file)
  if (file.endsWith('.png')) {
    const p = PNG.sync.read(buf)
    return { data: new Uint8ClampedArray(p.data), width: p.width, height: p.height }
  }
  const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true })
  return { data: new Uint8ClampedArray(j.data), width: j.width, height: j.height }
}
const encode = (img: RgbaImage): Buffer => {
  const p = new PNG({ width: img.width, height: img.height })
  p.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength)
  return PNG.sync.write(p)
}

/** Which expected values appear anywhere in the OCR text (format-agnostic, before real parsing exists). */
const score = (text: string, exp: any): string[] => {
  const digits = text.replace(/[.,]/g, '')
  const tokens = new Set(text.split(/\s+/))
  const [y, m, d] = exp.startDate.split('-').map(Number)
  const checks: Record<string, boolean> = {
    level: tokens.has(String(exp.level)),
    distance: digits.includes(String(exp.distanceKm).replace('.', '')),
    caught: digits.includes(String(exp.pokemonCaught)),
    stops: digits.includes(String(exp.pokestopsVisited)),
    totalXp: digits.includes(String(exp.totalXp)),
    start: text.includes(`${m}/${d}/${y}`) || text.includes(`${d}-${m}-${y}`),
  }
  if (exp.trainerName) checks.name = text.includes(exp.trainerName)
  if (exp.levelXp)
    checks.xpBar = digits.includes(String(exp.levelXp.current)) && digits.includes(String(exp.levelXp.required))
  return Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
}

const fixtures = fs.readdirSync(FIXTURES).filter((f) => /\.(png|jpg)$/.test(f)).sort()
const images = fixtures.map((f) => ({
  name: f.replace(/\..*$/, ''),
  img: decode(path.join(FIXTURES, f)),
  exp: JSON.parse(fs.readFileSync(path.join(FIXTURES, f.replace(/\..*$/, '.expected.json')), 'utf8')),
}))
const totalChecks = images.reduce((n, { exp }) => n + 6 + (exp.trainerName ? 1 : 0) + (exp.levelXp ? 1 : 0), 0)

const worker = await createWorker('eng', 1, { cachePath: process.env.TESS_CACHE ?? '.tesseract-cache' })
const rows: string[] = []
for (const [psmName, psm] of Object.entries(psms)) {
  await worker.setParameters({ tessedit_pageseg_mode: psm })
  for (const [pName, fn] of Object.entries(pipelines)) {
    let found = 0
    const misses: string[] = []
    const t0 = performance.now()
    for (const { name, img, exp } of images) {
      const { data } = await worker.recognize(encode(fn(img)))
      const miss = score(data.text, exp)
      const n = 6 + (exp.trainerName ? 1 : 0) + (exp.levelXp ? 1 : 0)
      found += n - miss.length
      if (miss.length) misses.push(`${name}:${miss.join('/')}`)
    }
    const ms = Math.round((performance.now() - t0) / images.length)
    const row = `${`${pName} [${psmName}]`.padEnd(26)} ${String(found).padStart(2)}/${totalChecks}  ${String(ms).padStart(5)}ms/img  ${misses.join(' ')}`
    rows.push(row)
    console.log(row)
  }
}
await worker.terminate()
