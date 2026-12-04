import { describe, it, expect } from 'vitest'
import type { Block } from 'tesseract.js'
import { flattenWords } from './ocrUtils'

const bbox = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 })
const word = (text: string, confidence: number, b: ReturnType<typeof bbox>) =>
  ({ text, confidence, bbox: b, symbols: [], choices: [], font_name: '' })

describe('flattenWords', () => {
  it('returns [] when Tesseract gave no blocks', () => {
    expect(flattenWords(null)).toEqual([])
  })

  it('flattens blocks → paragraphs → lines → words in reading order, keeping only text/confidence/bbox', () => {
    const blocks = [
      {
        paragraphs: [
          {
            lines: [
              { words: [word('Total', 95, bbox(0, 0, 50, 20)), word('XP:', 90, bbox(55, 0, 80, 20))] },
              { words: [word('54,999,269', 88, bbox(200, 0, 320, 20))] },
            ],
          },
        ],
      },
      { paragraphs: [{ lines: [{ words: [word('8/7/2026', 70, bbox(200, 40, 300, 60))] }] }] },
    ] as unknown as Block[]

    expect(flattenWords(blocks)).toEqual([
      { text: 'Total', confidence: 95, bbox: bbox(0, 0, 50, 20) },
      { text: 'XP:', confidence: 90, bbox: bbox(55, 0, 80, 20) },
      { text: '54,999,269', confidence: 88, bbox: bbox(200, 0, 320, 20) },
      { text: '8/7/2026', confidence: 70, bbox: bbox(200, 40, 300, 60) },
    ])
  })
})
