import { describe, it, expect } from 'vitest'
import type { OcrWord } from './ocrUtils'
import { extractFields, normalize, editDistance, fuzzyMatch } from './extract'

/** Lay out words left→right on a row at height y; `x` is where the first word starts */
const row = (y: number, x: number, ...texts: string[]): OcrWord[] => {
  let cx = x
  return texts.map((text) => {
    const w = { text, confidence: 95, bbox: { x0: cx, y0: y, x1: cx + text.length * 10, y1: y + 30 } }
    cx = w.bbox.x1 + 8
    return w
  })
}
/** Label at x=130, value column at x=400, like the real screen */
const stat = (y: number, label: string[], value: string[]) => [...row(y, 130, ...label), ...row(y, 400, ...value)]

const profile = (): OcrWord[] => [
  ...row(600, 230, 'TOTAL', 'ACTIVITY'),
  ...stat(680, ['Distance', 'Walked'], ['1,505.5', 'km']),
  ...stat(735, ['Pokémon', 'Caught'], ['60,733']),
  ...stat(790, ['PokéStops', 'Visited:'], ['26,637']),
  ...stat(845, ['Total', 'XP:'], ['54,999,269']),
  ...stat(900, ['Start', 'Date:'], ['8/7/2026']),
  ...row(1140, 160, 'You', 'walked', '32.3', 'km'),
]

describe('helpers', () => {
  it('normalize strips accents, case and punctuation', () => {
    expect(normalize('PokéStops')).toBe('pokestops')
    expect(normalize('XP:')).toBe('xp')
    expect(normalize('Visited:')).toBe('visited')
  })

  it('editDistance', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3)
    expect(editDistance('', 'abc')).toBe(3)
    expect(editDistance('same', 'same')).toBe(0)
  })

  it('fuzzyMatch allows ~1 typo per 4 letters, none for short words', () => {
    expect(fuzzyMatch('Pokéstops', 'pokestops')).toBe(true)
    expect(fuzzyMatch('Distanoe', 'distance')).toBe(true)
    expect(fuzzyMatch('Dlstanoe', 'distance')).toBe(true) // 2 typos in 8 letters
    expect(fuzzyMatch('Dlstan0o', 'distance')).toBe(false) // 3 typos
    expect(fuzzyMatch('XP:', 'xp')).toBe(true)
    expect(fuzzyMatch('XR', 'xp')).toBe(false)
    expect(fuzzyMatch('(@', 'xp')).toBe(false)
  })
})

describe('extractFields', () => {
  it('reads every Total Activity value', () => {
    expect(extractFields(profile())).toEqual({
      distanceKm: 1505.5,
      pokemonCaught: 60733,
      pokestopsVisited: 26637,
      totalXp: 54999269,
      startDate: '2026-08-07',
    })
  })

  it('does not take "You walked 32.3 km this week" for Distance Walked', () => {
    expect(extractFields(profile()).distanceKm).toBe(1505.5)
  })

  it('ignores word order in the list (sparse OCR mode can emit labels and values separately)', () => {
    const shuffled = profile().reverse()
    expect(extractFields(shuffled)).toEqual(extractFields(profile()))
  })

  it('skips junk between label and value, e.g. the "(x)" close button', () => {
    const words = [...row(900, 130, 'Start', 'Date:'), ...row(900, 280, '(x)'), ...row(900, 400, '16-7-2016')]
    expect(extractFields(words).startDate).toBe('2016-07-16')
  })

  it('tolerates junk icons left of the label and OCR typos in it', () => {
    const words = [...row(845, 60, '[xr]'), ...stat(845, ['Totai', 'XP:'], ['54,999,269'])]
    expect(extractFields(words).totalXp).toBe(54999269)
  })

  it('handles European formatting', () => {
    const words = [
      ...stat(680, ['Distance', 'Walked'], ['9.732,6', 'km']),
      ...stat(735, ['Pokémon', 'Caught'], ['288.868']),
      ...stat(845, ['Total', 'XP:'], ['339.597.305']),
    ]
    expect(extractFields(words)).toMatchObject({ distanceKm: 9732.6, pokemonCaught: 288868, totalXp: 339597305 })
  })

  it('joins values OCR split into several words', () => {
    const words = stat(735, ['Pokémon', 'Caught'], ['60', '733'])
    expect(extractFields(words).pokemonCaught).toBe(60733)
  })

  it('returns null for missing labels and unreadable values', () => {
    const words = stat(735, ['Pokémon', 'Caught'], ['6O,7E3'])
    expect(extractFields(words)).toEqual({
      distanceKm: null,
      pokemonCaught: null,
      pokestopsVisited: null,
      totalXp: null,
      startDate: null,
    })
  })

  it('passes the date order through', () => {
    const words = stat(900, ['Start', 'Date:'], ['7/6/2016'])
    expect(extractFields(words).startDate).toBe('2016-07-06')
    expect(extractFields(words, { dateOrder: 'DMY' }).startDate).toBe('2016-06-07')
  })

  it('does not read a value from the row below or above', () => {
    const words = [...row(735, 130, 'Pokémon', 'Caught'), ...row(790, 400, '26,637')]
    expect(extractFields(words).pokemonCaught).toBeNull()
  })
})
