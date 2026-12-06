import { describe, it, expect } from 'vitest'
import type { SnapshotData } from './snapshot'
import { yearSummary, reviewYears } from './yearReview'

const base: SnapshotData = {
  trainerName: 'Ash',
  capturedOn: '2026-01-01',
  level: 45,
  levelXp: null,
  distanceKm: 1000,
  pokemonCaught: 10_000,
  pokestopsVisited: 5_000,
  totalXp: 50_000_000,
  startDate: '2025-01-01',
}
/** A reading `day` days after 2026-01-01 at a steady 10 caught, 2 km, 5 stops and 100,000 XP a day */
const steady = (capturedOn: string, over: Partial<SnapshotData> = {}): SnapshotData => {
  const d = (Date.parse(`${capturedOn}T00:00:00Z`) - Date.parse('2026-01-01T00:00:00Z')) / 86_400_000
  return {
    ...base,
    capturedOn,
    pokemonCaught: base.pokemonCaught + 10 * d,
    distanceKm: base.distanceKm + 2 * d,
    pokestopsVisited: base.pokestopsVisited + 5 * d,
    totalXp: base.totalXp + 100_000 * d,
    ...over,
  }
}

describe('yearSummary', () => {
  it('measures a whole year from Jan 1 to Jan 1 of the next year', () => {
    const y = yearSummary([steady('2026-01-01'), steady('2026-07-01'), steady('2027-01-01')], 2026)!
    expect(y.start.capturedOn).toBe('2026-01-01')
    expect(y.end.capturedOn).toBe('2027-01-01')
    expect(y.days).toBe(365)
    expect(y.daysInYear).toBe(365)
    expect(y.startOffsetDays).toBe(0)
    expect(y.endOffsetDays).toBe(0)
    expect(y.readings).toBe(3)
    expect(y.gained.pokemonCaught).toBe(3650)
    expect(y.gained.totalXp).toBe(36_500_000)
    expect(y.perDay.distanceKm).toBe(2)
    // lifetime average at the start: 10,000 caught over 365 days
    expect(y.vsLifetime.pokemonCaught).toBeCloseTo(10 / (10_000 / 365))
  })

  it('uses the readings nearest the year edges, even just outside it, and reports the offsets', () => {
    const list = [steady('2025-11-01'), steady('2025-12-29'), steady('2026-01-10'), steady('2026-12-20'), steady('2027-01-03'), steady('2027-03-01')]
    const y = yearSummary(list, 2026)!
    expect(y.start.capturedOn).toBe('2025-12-29')
    expect(y.end.capturedOn).toBe('2027-01-03')
    expect(y.startOffsetDays).toBe(-3)
    expect(y.endOffsetDays).toBe(2)
    expect(y.daysInYear).toBe(365) // the days outside the year don't count here
    expect(y.readings).toBe(4)
  })

  it('breaks a tie between one day before and one day after toward the inside of the year', () => {
    const y = yearSummary([steady('2025-12-31'), steady('2026-01-02'), steady('2026-12-31'), steady('2027-01-02')], 2026)!
    expect(y.start.capturedOn).toBe('2026-01-02')
    expect(y.end.capturedOn).toBe('2026-12-31')
  })

  it('ignores readings more than a month outside the year', () => {
    const y = yearSummary([steady('2025-11-15'), steady('2026-03-01'), steady('2026-06-01')], 2026)!
    expect(y.start.capturedOn).toBe('2026-03-01')
    expect(y.startOffsetDays).toBe(59)
  })

  it('a year in progress ends at the latest reading', () => {
    const y = yearSummary([steady('2026-08-02'), steady('2026-10-01'), steady('2026-12-05')], 2026)!
    expect(y.start.capturedOn).toBe('2026-08-02')
    expect(y.end.capturedOn).toBe('2026-12-05')
    expect(y.endOffsetDays).toBe(-27)
    expect(y.daysInYear).toBe(125)
  })

  it('is null without two different days in or near the year', () => {
    expect(yearSummary([], 2026)).toBeNull()
    expect(yearSummary([steady('2026-05-01')], 2026)).toBeNull()
    expect(yearSummary([steady('2026-05-01'), steady('2026-05-01', { totalXp: 1 })], 2026)).toBeNull()
    expect(yearSummary([steady('2025-03-01'), steady('2025-06-01')], 2026)).toBeNull()
    // only readings just outside on each side still measure the year
    expect(yearSummary([steady('2025-12-20'), steady('2027-01-10')], 2026)?.days).toBe(386)
  })

  it('collapses same-day uploads to the one with the most XP', () => {
    const y = yearSummary([steady('2026-01-01'), steady('2026-12-31'), steady('2026-12-31', { totalXp: 1 })], 2026)!
    expect(y.readings).toBe(2)
    expect(y.end.totalXp).toBe(base.totalXp + 100_000 * 364)
  })

  it('lists level-ups by the first reading at each new level', () => {
    const y = yearSummary(
      [steady('2026-01-01'), steady('2026-03-01', { level: 46 }), steady('2026-04-01', { level: 46 }), steady('2026-09-01', { level: 48 }), steady('2027-01-01', { level: 48 })],
      2026,
    )!
    expect(y.levels).toEqual({ from: 45, to: 48, gained: 3 })
    expect(y.levelUps).toEqual([
      { level: 46, firstSeenOn: '2026-03-01' },
      { level: 48, firstSeenOn: '2026-09-01' },
    ])
  })

  it('spreads each gap over its days to get months, inside the year only', () => {
    // Dec 26 → Jan 11: 16 days at 100 caught a day; 10 of them fall in January
    const list = [
      steady('2025-12-26', { pokemonCaught: 0 }),
      steady('2026-01-11', { pokemonCaught: 1600 }),
      steady('2026-02-01', { pokemonCaught: 1810 }), // 21 days at 10/day
    ]
    const y = yearSummary(list, 2026)!
    expect(y.months.map((m) => m.month)).toEqual(['2026-01'])
    const jan = y.months[0]
    expect(jan.coveredDays).toBe(31)
    expect(jan.gained.pokemonCaught).toBe(1000 + 210)
    expect(jan.perDay.pokemonCaught).toBeCloseTo(1210 / 31)
    expect(jan.longestGapDays).toBe(21)
  })

  it('best month is the highest per-day rate among months at least half covered', () => {
    const list = [
      steady('2026-01-01', { pokemonCaught: 0 }),
      steady('2026-02-01', { pokemonCaught: 310 }), // Jan: 10/day
      steady('2026-03-01', { pokemonCaught: 870 }), // Feb: 20/day
      steady('2026-03-20', { pokemonCaught: 1250 }), // Mar 1–19: 20/day (19 of 31 days)
      steady('2026-04-05', { pokemonCaught: 1250, totalXp: 1e9 }), // Mar 20 – Apr 4: 0 caught
      steady('2026-04-15', { pokemonCaught: 2250 }), // Apr 5–14: 100/day, only 10 days → not eligible
    ]
    const y = yearSummary(list, 2026)!
    expect(y.months.map((m) => [m.month, m.coveredDays])).toEqual([
      ['2026-01', 31],
      ['2026-02', 28],
      ['2026-03', 31],
      ['2026-04', 14],
    ])
    expect(y.bestMonth.pokemonCaught?.month).toBe('2026-02') // 20/day; March is 380/31 ≈ 12.3/day
    expect(y.bestMonth.totalXp?.month).toBe('2026-03') // the jump to 1e9 lands in Mar 20 – Apr 4, mostly March
  })

  it('best month is null when no month is half covered', () => {
    const y = yearSummary([steady('2026-05-20'), steady('2026-06-05')], 2026)!
    expect(y.months.map((m) => m.coveredDays)).toEqual([12, 4])
    expect(y.bestMonth.pokemonCaught).toBeNull()
  })

  it('reviewYears offers years with at least 30 covered days, newest first', () => {
    expect(reviewYears([])).toEqual([])
    // 2025: Nov 1 → Jan 5 covers 61 days of 2025; 2026: Jan 5 → Jan 20 is only 15
    expect(reviewYears([steady('2025-11-01'), steady('2026-01-05'), steady('2026-01-20')])).toEqual([2025])
    expect(reviewYears([steady('2025-11-01'), steady('2026-01-05'), steady('2026-03-01')])).toEqual([2026, 2025])
    // a reading on Jan 3 can close the year before, though no reading falls in it… but one reading alone can't
    expect(reviewYears([steady('2026-01-03')])).toEqual([])
    expect(reviewYears([steady('2025-12-01'), steady('2025-12-20')])).toEqual([])
  })
})
