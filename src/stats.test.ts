import { describe, it, expect } from 'vitest'
import type { SnapshotData } from './snapshot'
import { daysBetween, addDays, isIsoDate, isTime, lifetimeRates, onePerDay, intervals, bestWorst, levelEta, busyDays } from './stats'

const base: SnapshotData = {
  trainerName: 'Ash',
  capturedOn: '2026-01-01',
  level: 45,
  levelXp: { current: 4_000_000, required: 15_500_000 },
  distanceKm: 1000,
  pokemonCaught: 10_000,
  pokestopsVisited: 5_000,
  totalXp: 50_000_000,
  startDate: '2025-01-01', // 365 days before 2026-01-01
}
const snap = (over: Partial<SnapshotData>): SnapshotData => ({ ...base, ...over })

describe('date helpers', () => {
  it('daysBetween counts whole days, across leap years and DST changes', () => {
    expect(daysBetween('2025-01-01', '2026-01-01')).toBe(365)
    expect(daysBetween('2024-01-01', '2025-01-01')).toBe(366)
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2) // US DST starts 2026-03-08
    expect(daysBetween('2026-01-02', '2026-01-01')).toBe(-1)
  })

  it('isIsoDate accepts only real calendar dates', () => {
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2023-02-29')).toBe(false)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(isIsoDate('7/14/2016')).toBe(false)
    expect(isIsoDate(20260101)).toBe(false)
  })

  it('addDays', () => {
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('4.1 lifetimeRates', () => {
  it('divides each total by days since the start date', () => {
    const r = lifetimeRates(base)
    expect(r.days).toBe(365)
    expect(r.perDay.distanceKm).toBeCloseTo(1000 / 365)
    expect(r.perDay.pokemonCaught).toBeCloseTo(10_000 / 365)
    expect(r.perDay.pokestopsVisited).toBeCloseTo(5_000 / 365)
    expect(r.perDay.totalXp).toBeCloseTo(50_000_000 / 365)
  })

  it('counts at least one day (captured on the start date)', () => {
    expect(lifetimeRates(snap({ capturedOn: '2025-01-01' })).days).toBe(1)
  })

  it('works on a real fixture (t2: 7/14/2016 → 2025-07-20)', () => {
    const t2 = snap({ startDate: '2016-07-14', capturedOn: '2025-07-20', pokemonCaught: 66369 })
    const r = lifetimeRates(t2)
    expect(r.days).toBe(3293)
    expect(r.perDay.pokemonCaught).toBeCloseTo(20.15, 2)
  })
})

describe('4.2 intervals', () => {
  const a = base
  const b = snap({ capturedOn: '2026-01-08', distanceKm: 1035, pokemonCaught: 10_700, pokestopsVisited: 5_140, totalXp: 51_400_000 })
  const c = snap({ capturedOn: '2026-01-11', distanceKm: 1041, pokemonCaught: 10_730, pokestopsVisited: 5_170, totalXp: 51_430_000 })

  it('no intervals from 0 or 1 snapshots', () => {
    expect(intervals([])).toEqual([])
    expect(intervals([a])).toEqual([])
  })

  it('delta, per-day and × lifetime average for each consecutive pair, in date order', () => {
    const ivs = intervals([c, a, b])
    expect(ivs.map((iv) => [iv.from.capturedOn, iv.to.capturedOn, iv.days])).toEqual([
      ['2026-01-01', '2026-01-08', 7],
      ['2026-01-08', '2026-01-11', 3],
    ])
    const [first] = ivs
    expect(first.delta).toEqual({ distanceKm: 35, pokemonCaught: 700, pokestopsVisited: 140, totalXp: 1_400_000 })
    expect(first.perDay).toEqual({ distanceKm: 5, pokemonCaught: 100, pokestopsVisited: 20, totalXp: 200_000 })
    // vs the lifetime average as of the interval's start (a): 10,000 caught / 365 days ≈ 27.4/day
    expect(first.vsLifetime.pokemonCaught).toBeCloseTo(100 / (10_000 / 365))
    expect(first.vsLifetime.distanceKm).toBeCloseTo(5 / (1000 / 365))
  })

  it('vsLifetime is null when the lifetime average is 0', () => {
    const zero = snap({ pokestopsVisited: 0 })
    const later = snap({ capturedOn: '2026-01-02', pokestopsVisited: 10 })
    expect(intervals([zero, later])[0].vsLifetime.pokestopsVisited).toBeNull()
  })

  it('same-day re-uploads collapse to the latest reading (most XP) so no 0-day intervals', () => {
    const early = snap({ capturedOn: '2026-01-08', totalXp: 51_000_000 })
    expect(onePerDay([a, early, b]).map((s) => s.totalXp)).toEqual([50_000_000, 51_400_000])
    const ivs = intervals([a, early, b])
    expect(ivs).toHaveLength(1)
    expect(ivs[0].to).toBe(b)
  })
})

describe('4.3 bestWorst', () => {
  const s0 = base
  const s1 = snap({ capturedOn: '2026-01-08', pokemonCaught: 10_700, totalXp: 51_400_000 }) // 100/day
  const s2 = snap({ capturedOn: '2026-01-15', pokemonCaught: 10_910, totalXp: 51_500_000 }) // 30/day
  const s3 = snap({ capturedOn: '2026-01-17', pokemonCaught: 11_310, totalXp: 51_510_000 }) // 200/day

  it('null for every metric when there are no intervals', () => {
    expect(bestWorst([])).toEqual({ distanceKm: null, pokemonCaught: null, pokestopsVisited: null, totalXp: null })
  })

  it('finds the highest and lowest per-day interval for each metric independently', () => {
    const bw = bestWorst(intervals([s0, s1, s2, s3]))
    expect(bw.pokemonCaught!.best.to.capturedOn).toBe('2026-01-17')
    expect(bw.pokemonCaught!.worst.to.capturedOn).toBe('2026-01-15')
    expect(bw.totalXp!.best.to.capturedOn).toBe('2026-01-08') // 200k/day
    expect(bw.totalXp!.worst.to.capturedOn).toBe('2026-01-17') // 5k/day
  })

  it('a single interval is both best and worst; ties go to the earlier interval', () => {
    const one = bestWorst(intervals([s0, s1]))
    expect(one.pokemonCaught!.best).toBe(one.pokemonCaught!.worst)
    const flat = bestWorst(intervals([s0, s1, s2, s3])) // distance is 0/day in every interval
    expect(flat.distanceKm!.best.to.capturedOn).toBe('2026-01-08')
    expect(flat.distanceKm!.worst.to.capturedOn).toBe('2026-01-08')
  })
})

describe('4.4 levelEta', () => {
  it('null with no snapshots', () => {
    expect(levelEta([])).toBeNull()
  })

  it('uses the most recent interval’s XP rate', () => {
    const prev = snap({ capturedOn: '2025-12-25', totalXp: 50_000_000 - 7 * 250_000 })
    // remaining 11,500,000 at 250,000/day → 46 days
    expect(levelEta([prev, base])).toEqual({
      status: 'eta',
      level: 46,
      remainingXp: 11_500_000,
      xpPerDay: 250_000,
      basis: 'recent',
      days: 46,
      date: '2026-02-16',
    })
  })

  it('falls back to the lifetime average with a single snapshot', () => {
    const eta = levelEta([base])
    expect(eta).toMatchObject({ status: 'eta', basis: 'lifetime', remainingXp: 11_500_000 })
    if (eta?.status === 'eta') {
      expect(eta.xpPerDay).toBeCloseTo(50_000_000 / 365)
      expect(eta.days).toBe(Math.ceil(11_500_000 / (50_000_000 / 365))) // 84
    }
  })

  it('XP already past the requirement → only level-up tasks remain (t2: 39,774,767 / 21,000,000)', () => {
    expect(levelEta([snap({ level: 47, levelXp: { current: 39_774_767, required: 21_000_000 } })])).toEqual({
      status: 'xp-done',
      level: 48,
    })
  })

  it('no XP bar on the latest screenshot → no target', () => {
    expect(levelEta([snap({ level: 50, levelXp: null })])).toEqual({ status: 'no-target' })
  })

  it('no XP gained in the last interval → no pace', () => {
    const prev = snap({ capturedOn: '2025-12-25' })
    expect(levelEta([prev, base])).toEqual({ status: 'no-pace', level: 46, remainingXp: 11_500_000 })
  })
})

describe('isTime', () => {
  it('24-hour HH:MM only', () => {
    expect(isTime('08:15')).toBe(true)
    expect(isTime('24:00')).toBe(false)
    expect(isTime('8:15')).toBe(false)
    expect(isTime(undefined)).toBe(false)
  })
})

describe('busyDays (10c.3)', () => {
  const morning = snap({ capturedOn: '2026-01-10', capturedTime: '08:00', pokemonCaught: 10_000, distanceKm: 1000, totalXp: 50_000_000 })
  const noon = snap({ capturedOn: '2026-01-10', capturedTime: '12:30', pokemonCaught: 10_150, distanceKm: 1006, totalXp: 50_200_000 })
  const night = snap({ capturedOn: '2026-01-10', capturedTime: '20:00', pokemonCaught: 10_360, distanceKm: 1015, totalXp: 50_600_000 })
  const other = snap({ capturedOn: '2026-01-03' })

  it('first vs last upload of each day with 2+, newest first, with per-hour rates', () => {
    const later = [snap({ capturedOn: '2026-01-12', totalXp: 51_000_000 }), snap({ capturedOn: '2026-01-12', totalXp: 51_100_000, pokemonCaught: 10_400 })]
    const days = busyDays([night, other, morning, noon, ...later])
    expect(days.map((d) => d.date)).toEqual(['2026-01-12', '2026-01-10'])
    const d = days[1]
    expect(d).toMatchObject({ first: morning, last: night, uploads: 3, hours: 12 })
    expect(d.delta).toMatchObject({ pokemonCaught: 360, distanceKm: 15, totalXp: 600_000 })
    expect(d.perHour).toMatchObject({ pokemonCaught: 30, totalXp: 50_000 })
  })

  it('without times: ordered by XP, no hours or per-hour', () => {
    const a = { ...morning, capturedTime: undefined }
    const b = { ...night, capturedTime: undefined }
    const [d] = busyDays([b, a])
    expect(d).toMatchObject({ first: a, last: b, hours: null, perHour: null })
    expect(d.delta.pokemonCaught).toBe(360)
  })

  it('no busy days with one upload per day', () => {
    expect(busyDays([morning, other])).toEqual([])
  })
})
