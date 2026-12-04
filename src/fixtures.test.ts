// End-to-end parsing check on real screenshots, without running Tesseract:
// fixtures/<name>.ocr.json (from `npm run dump-ocr`) → extractFields → must match <name>.expected.json.
import { describe, it, expect } from 'vitest'
import { extractFields } from './extract'
import type { OcrWord } from './ocrUtils'

const baseName = (p: string) => p.replace(/^.*\//, '').replace(/\..*$/, '')
const byName = <T,>(modules: Record<string, T>) =>
  Object.fromEntries(Object.entries(modules).map(([p, m]) => [baseName(p), m]))

const images = Object.keys(import.meta.glob('../fixtures/*.{png,jpg,jpeg}')).map(baseName).sort()
const ocr = byName(import.meta.glob<{ words: OcrWord[] }>('../fixtures/*.ocr.json', { eager: true, import: 'default' }))
const expected = byName(import.meta.glob<Record<string, unknown>>('../fixtures/*.expected.json', { eager: true, import: 'default' }))

describe('fixtures', () => {
  it('finds the fixture images', () => {
    expect(images.length).toBeGreaterThan(0)
  })

  it('every fixture image has expected.json and ocr.json (run `npm run dump-ocr` after adding images)', () => {
    const missing = images.flatMap((n) => [
      ...(expected[n] ? [] : [`${n}.expected.json`]),
      ...(ocr[n] ? [] : [`${n}.ocr.json`]),
    ])
    expect(missing).toEqual([])
  })

  describe.each(images.filter((n) => ocr[n] && expected[n]))('%s', (name) => {
    it('extractFields matches expected.json', () => {
      const exp = expected[name]
      expect(extractFields(ocr[name].words)).toEqual({
        trainerName: exp.trainerName,
        level: exp.level,
        levelXp: exp.levelXp,
        distanceKm: exp.distanceKm,
        pokemonCaught: exp.pokemonCaught,
        pokestopsVisited: exp.pokestopsVisited,
        totalXp: exp.totalXp,
        startDate: exp.startDate,
      })
    })
  })
})
