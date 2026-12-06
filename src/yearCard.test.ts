import { describe, it, expect } from 'vitest'
import type { SnapshotData } from './snapshot'
import { yearSummary } from './yearReview'
import { yearCardView, fmtRange } from './yearCard'
import { fmtDate } from './dashboardData'

const snap = (capturedOn: string, d: number, over: Partial<SnapshotData> = {}): SnapshotData => ({
  trainerName: 'Ash Ketch',
  capturedOn,
  level: 45,
  levelXp: null,
  distanceKm: 1000 + 2 * d,
  pokemonCaught: 10_000 + 10 * d,
  pokestopsVisited: 5_000 + 5 * d,
  totalXp: 50_000_000 + 100_000 * d,
  startDate: '2025-01-01',
  ...over,
})

const fullYear = [
  snap('2026-01-01', 0),
  snap('2026-02-01', 31, { level: 46 }),
  snap('2026-03-01', 59, { level: 46, totalXp: 60_000_000 }), // big February: 6.9M XP in 28 days
  snap('2026-07-01', 181, { level: 47 }),
  snap('2027-01-01', 365, { level: 47 }),
]

describe('yearCardView', () => {
  it('a whole past year', () => {
    const v = yearCardView(yearSummary(fullYear, 2026)!, 'km', '2027-02-01')
    expect(v.trainerName).toBe('Ash Ketch')
    expect(v.title).toBe('2026 in review')
    expect(v.range).toBe(`${fmtRange('2026-01-01', '2027-01-01')} · 365 days · 5 screenshots`)
    expect(v.stats.map((s) => s.label)).toEqual(['Distance walked', 'Pokémon caught', 'PokéStops visited', 'Total XP'])
    const caught = v.stats[1]
    expect(caught.value).toBe('+3,650')
    expect(caught.rate).toBe(`10 a day · ${(0.4).toLocaleString()}× your average`) // 10/day vs 27.4/day lifetime
    expect(caught.bestMonth).toBe(`Best month: ${fmtDate('2026-01-01', { month: 'long' })}`) // ties go to the earliest
    expect(v.stats[0].value).toBe('+730 km')
    expect(v.stats[3].value).toBe('+36,500,000 XP')
    expect(v.stats[3].bestMonth).toBe(`Best month: ${fmtDate('2026-02-01', { month: 'long' })}`)
    expect(v.levels).toBe('Level 45 → 47')
    expect(v.levelDetail).toBe(`Reached 46 on ${fmtDate('2026-02-01', { month: 'short', day: 'numeric' })} · 47 on ${fmtDate('2026-07-01', { month: 'short', day: 'numeric' })}`)
    expect(v.fileName).toBe('pogo-diary-2026-AshKetch.png')
  })

  it('12 monthly XP bars with only the best month labelled', () => {
    const v = yearCardView(yearSummary(fullYear, 2026)!, 'km', '2027-02-01')
    expect(v.bars).toHaveLength(12)
    expect(v.bars[0].name).toBe(fmtDate('2026-01-01', { month: 'long' }))
    expect(v.bars[0].value).toBe(100_000)
    expect(v.bars[1].value).toBeCloseTo(6_900_000 / 28)
    expect(v.bars.filter((b) => b.valueLabel !== null).map((b) => b.name)).toEqual([fmtDate('2026-02-01', { month: 'long' })])
  })

  it('a year still going says "so far"; months without readings have no bar', () => {
    const list = [snap('2026-08-02', 213), snap('2026-10-01', 273), snap('2026-12-05', 338)]
    const v = yearCardView(yearSummary(list, 2026)!, 'mi', '2026-12-06')
    expect(v.title).toBe('2026 so far')
    expect(v.bars.slice(0, 7).every((b) => b.value === null)).toBe(true)
    expect(v.bars[11].value).toBe(100_000) // Dec 1–4
    expect(v.bars.map((b) => b.partial)).toEqual([...Array(11).fill(false), true]) // Aug has 30 days, Dec only 4
    expect(v.note).toContain('Pale bars')
    expect(v.months.map((m) => m.covered)).toEqual(['30 of 31 days', '30 of 30 days', '31 of 31 days', '30 of 30 days', '4 of 31 days'])
    expect(v.months[0].perDay.pokemonCaught).toBe('10')
    expect(v.months[0].perDay.totalXp).toBe('100K')
    expect(v.stats[0].value).toBe('+250 mi')
    expect(v.levelDetail).toBe('No level-ups this year')
    expect(v.levels).toBe('Level 45')
    // the same readings looked at in a later year are a finished (if partial) year
    expect(yearCardView(yearSummary(list, 2026)!, 'km', '2027-01-10').title).toBe('2026 in review')
  })

  it('level gained without a reading at each step', () => {
    const v = yearCardView(yearSummary([snap('2026-01-01', 0), snap('2026-12-31', 364, { level: 47 })], 2026)!, 'km', '2027-01-01')
    expect(v.levelDetail).toBe(`Reached 47 on ${fmtDate('2026-12-31', { month: 'short', day: 'numeric' })}`)
  })

  it('more than 4 level-ups are summarised', () => {
    const list = [40, 41, 42, 43, 44, 45, 46].map((level, i) => snap(`2026-0${i + 1}-01`, i * 30, { level }))
    const v = yearCardView(yearSummary(list, 2026)!, 'km', '2026-12-06')
    const day = (iso: string) => fmtDate(iso, { month: 'short', day: 'numeric' })
    expect(v.levelDetail).toBe(`6 levels gained · first new level on ${day('2026-02-01')} · level 46 on ${day('2026-07-01')}`)
  })

  it('no pale-bar note when every month is at least half covered', () => {
    expect(yearCardView(yearSummary(fullYear, 2026)!, 'km', '2027-02-01').note).not.toContain('Pale')
  })

  it('fmtRange names the year once when both dates share it', () => {
    expect(fmtRange('2026-03-03', '2026-12-30')).toBe(`${fmtDate('2026-03-03', { month: 'short', day: 'numeric' })} – ${fmtDate('2026-12-30')}`)
    expect(fmtRange('2025-12-29', '2027-01-03')).toBe(`${fmtDate('2025-12-29')} – ${fmtDate('2027-01-03')}`)
  })

  it('file name falls back when the trainer name has no letters or digits', () => {
    const v = yearCardView(yearSummary(fullYear.map((s) => ({ ...s, trainerName: '???' })), 2026)!, 'km', '2027-02-01')
    expect(v.fileName).toBe('pogo-diary-2026-trainer.png')
  })
})
