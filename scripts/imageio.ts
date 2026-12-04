// Shared helpers for Node scripts: read fixture images into RGBA and write RGBA as PNG.
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import jpeg from 'jpeg-js'
import type { RgbaImage } from '../src/preprocess.ts'

export const FIXTURES = path.resolve(import.meta.dirname, '../fixtures')

/** Fixture image files (png/jpg) with their base name, sorted. */
export const listFixtures = () =>
  fs
    .readdirSync(FIXTURES)
    .filter((f) => /\.(png|jpe?g)$/i.test(f))
    .sort()
    .map((f) => ({ name: f.replace(/\.[^.]+$/, ''), file: path.join(FIXTURES, f) }))

export const decode = (file: string): RgbaImage => {
  const buf = fs.readFileSync(file)
  if (file.toLowerCase().endsWith('.png')) {
    const p = PNG.sync.read(buf)
    return { data: new Uint8ClampedArray(p.data), width: p.width, height: p.height }
  }
  const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true })
  return { data: new Uint8ClampedArray(j.data), width: j.width, height: j.height }
}

export const encode = (img: RgbaImage): Buffer => {
  const p = new PNG({ width: img.width, height: img.height })
  p.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength)
  return PNG.sync.write(p)
}
