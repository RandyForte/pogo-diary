import { describe, it, expect } from 'vitest'
import type { SnapshotData } from './snapshot'
import { intervals } from './stats'
import {
  fmtCompact,
  fmtRate,
  fmtDate,
  toChartTime,
  trainersByRecency,
  statTiles,
  sinceLastUpload,
  cumulativeSeries,
  rateSeries,
  goalCardText,
  uploadNudge,
} from './dashboardData'
import { goalPace, goalProgress, type GoalData } from './goals'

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
const snap = (over: Partial<SnapshotData>): SnapshotData => ({ ...base, ...over })
const a = base
const b = snap({ capturedOn: '2026-01-08', distanceKm: 1035, pokemonCaught: 10_700, pokestopsVisited: 5_140, totalXp: 51_400_000 })

describe('formatting', () => {
  it('compacts only large numbers', () => {
    expect(fmtCompact(99_999)).toBe((99_999).toLocaleString())
    expect(fmtCompact(139_774_767)).toBe((139_774_767).toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 }))
  })

  it('rates: one decimal under 10', () => {
    expect(fmtRate(2.74)).toBe((2.7).toLocaleString())
    expect(fmtRate(27.4)).toBe('27')
  })

  it('dates and chart times use the local calendar day', () => {
    expect(fmtDate('2026-01-08')).toBe(new Date(2026, 0, 8).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }))
    expect(new Date(toChartTime('2026-01-08') * 1000).getDate()).toBe(8)
  })
})

describe('trainersByRecency', () => {
  it('most recently updated trainer first', () => {
    const alt = snap({ trainerName: 'Alt', capturedOn: '2026-02-01' })
    expect(trainersByRecency([a, b, alt]).map((g) => g.trainerName)).toEqual(['Alt', 'Ash'])
    expect(trainersByRecency([a, snap({ trainerName: 'Alt', capturedOn: '2025-12-01' })]).map((g) => g.trainerName)).toEqual(['Ash', 'Alt'])
  })
})

describe('statTiles', () => {
  it('totals with lifetime per-day rates', () => {
    const tiles = statTiles(base)
    expect(tiles.map((t) => t.label)).toEqual(['Distance walked', 'Pokémon caught', 'PokéStops visited', 'Total XP'])
    const caught = tiles[1]
    expect(caught.total).toBe(10_000)
    expect(caught.value).toBe((10_000).toLocaleString())
    expect(caught.perDay).toBeCloseTo(10_000 / 365)
    expect(caught.sub).toBe(`27 per day since ${fmtDate('2025-01-01')}`)
    expect(tiles[0].value).toBe(`${(1000).toLocaleString()} km`)
    expect(tiles[0].sub).toBe(`${(2.7).toLocaleString()} km per day since ${fmtDate('2025-01-01')}`)
  })
})

describe('sinceLastUpload', () => {
  it('null with one upload day', () => {
    expect(sinceLastUpload([a])).toBeNull()
  })

  it('phrases the latest interval with × lifetime average', () => {
    const r = sinceLastUpload([a, b])!
    expect(r.interval.days).toBe(7)
    const caught = r.lines.find((l) => l.metric === 'pokemonCaught')!
    expect(caught.text).toBe('+700 catches in 7 days')
    expect(caught.comparison).toBe(`${(100 / (10_000 / 365)).toFixed(1)}× your average`) // 3.7×
    expect(r.lines.find((l) => l.metric === 'distanceKm')!.text).toBe('+35 km in 7 days')
    expect(r.lines.find((l) => l.metric === 'totalXp')!.text).toBe(
      `+${(1_400_000).toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })} XP in 7 days`,
    )
  })

  it('singular, zero and negative changes', () => {
    const c = snap({ capturedOn: '2026-01-02', pokemonCaught: 10_001, pokestopsVisited: 5_000, distanceKm: 999 })
    const lines = sinceLastUpload([a, c])!.lines
    expect(lines.find((l) => l.metric === 'pokemonCaught')!.text).toBe('+1 catch in 1 day')
    expect(lines.find((l) => l.metric === 'pokestopsVisited')!.text).toBe('±0 PokéStops in 1 day')
    expect(lines.find((l) => l.metric === 'distanceKm')!.text).toBe('−1 km in 1 day')
  })
})

describe('chart series', () => {
  it('cumulative: one point per upload day, in date order', () => {
    const s = cumulativeSeries([b, a], 'pokemonCaught')
    expect(s.dates).toEqual(['2026-01-01', '2026-01-08'])
    expect(s.y).toEqual([10_000, 10_700])
    expect(s.x).toEqual([toChartTime('2026-01-01'), toChartTime('2026-01-08')])
  })

  it('rate: a step per interval, held until the interval ends', () => {
    const c = snap({ capturedOn: '2026-01-11', pokemonCaught: 10_730, totalXp: 51_430_000 })
    const s = rateSeries(intervals([a, b, c]), 'pokemonCaught')
    expect(s.x).toEqual([toChartTime('2026-01-01'), toChartTime('2026-01-08'), toChartTime('2026-01-11')])
    expect(s.y).toEqual([100, 10, 10])
    expect(rateSeries([], 'pokemonCaught')).toEqual({ x: [], y: [] })
  })
})

describe('goalCardText', () => {
  const later = snap({ capturedOn: '2026-01-11', pokemonCaught: 10_300, totalXp: 50_100_000 })
  const goal: GoalData = { trainerName: 'Ash', metric: 'pokemonCaught', target: 11_000, targetDate: '2026-02-10', createdOn: '2026-01-01' }
  const text = (g: GoalData, today = '2026-01-12', list = [a, later], unit: 'km' | 'mi' = 'km') =>
    goalCardText(g, goalPace(list, g, today)!, goalProgress(list, g), unit)

  it('on track: needed vs doing, projected date, progress since set', () => {
    expect(text(goal)).toEqual({
      title: `Pokémon caught: 11,000 by ${fmtDate('2026-02-10')}`,
      status: 'On track · 6 days ahead',
      detail: `Need 23/day · doing 30/day · at this pace: ${fmtDate('2026-02-04')}`,
      progress: `10,300 of 11,000 catches · 30% of the way since ${fmtDate('2026-01-01')}`,
    })
  })

  it('behind, and lifetime pace with one snapshot', () => {
    expect(text({ ...goal, target: 12_000 }).status).toBe('Behind · 27 days late at this pace')
    expect(text(goal, '2026-01-01', [a]).detail).toMatch(/^Need 25\/day · doing 27\/day \(lifetime average\)/)
  })

  it('no progress, reached, missed', () => {
    expect(text(goal, '2026-01-12', [a, snap({ capturedOn: '2026-01-11' })]).status).toBe('No progress since the previous upload, so no estimate')
    expect(text({ ...goal, target: 10_300 }).status).toBe(`Reached ${fmtDate('2026-01-11')} · 30 days early`)
    expect(text({ ...goal, targetDate: '2026-01-05' }, '2026-01-12')).toMatchObject({
      status: 'Missed · 700 short',
      detail: `The target date was ${fmtDate('2026-01-05')}.`,
    })
  })

  it('distance goals carry the unit', () => {
    const t = text({ ...goal, metric: 'distanceKm', target: 1100 })
    expect(t.title).toBe(`Distance walked: 1,100 km by ${fmtDate('2026-02-10')}`)
    expect(t.detail).toMatch(/^Need 3\.3 km\/day · doing 0 km\/day/)
  })
})

describe('uploadNudge', () => {
  it('nudges from 7 days after the latest upload', () => {
    expect(uploadNudge('2026-12-01', '2026-12-07')).toBeNull()
    expect(uploadNudge('2026-12-01', '2026-12-08')).toBe('Last upload 7 days ago. Add a screenshot for finer charts and up-to-date goals.')
    expect(uploadNudge('2026-11-26', '2026-12-05')).toMatch(/^Last upload 9 days ago/)
  })

  it('never for an upload today or a future-dated one', () => {
    expect(uploadNudge('2026-12-05', '2026-12-05')).toBeNull()
    expect(uploadNudge('2026-12-09', '2026-12-05')).toBeNull()
  })
})
