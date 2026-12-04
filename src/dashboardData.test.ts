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
} from './dashboardData'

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
