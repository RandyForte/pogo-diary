import { describe, it, expect } from 'vitest'
import type { SnapshotData } from './snapshot'
import { goalPace } from './goals'

const base: SnapshotData = {
  trainerName: 'Ash',
  capturedOn: '2026-01-01',
  level: 45,
  levelXp: null,
  distanceKm: 1000,
  pokemonCaught: 10_000,
  pokestopsVisited: 5_000,
  totalXp: 50_000_000,
  startDate: '2025-01-01', // 365 days before 2026-01-01
}
const snap = (over: Partial<SnapshotData>): SnapshotData => ({ ...base, ...over })

// 300 catches over 10 days = 30/day recently
const s1 = snap({})
const s2 = snap({ capturedOn: '2026-01-11', pokemonCaught: 10_300, totalXp: 50_100_000 })
const today = '2026-01-12'

describe('goalPace', () => {
  it('returns null with no snapshots', () => {
    expect(goalPace([], { metric: 'pokemonCaught', target: 1, targetDate: '2026-12-31' }, today)).toBeNull()
  })

  it('on track: needed pace below the recent pace, projected before the target date', () => {
    const p = goalPace([s1, s2], { metric: 'pokemonCaught', target: 11_000, targetDate: '2026-02-10' }, today)
    expect(p).toMatchObject({
      status: 'active',
      current: 10_300,
      remaining: 700,
      asOf: '2026-01-11',
      daysLeft: 30,
      recentPerDay: 30,
      pacePerDay: 30,
      basis: 'recent',
      projectedDate: '2026-02-04', // ceil(700 / 30) = 24 days
      daysAhead: 6,
      onTrack: true,
    })
    if (p?.status !== 'active') throw new Error('expected active')
    expect(p.neededPerDay).toBeCloseTo(700 / 30)
    expect(p.lifetimePerDay).toBeCloseTo(10_300 / 375)
  })

  it('behind: projected after the target date, negative days ahead', () => {
    const p = goalPace([s1, s2], { metric: 'pokemonCaught', target: 12_000, targetDate: '2026-02-10' }, today)
    expect(p).toMatchObject({ status: 'active', remaining: 1_700, projectedDate: '2026-03-09', daysAhead: -27, onTrack: false })
  })

  it('one snapshot: projects from the lifetime average', () => {
    const p = goalPace([s1], { metric: 'pokemonCaught', target: 10_365, targetDate: '2026-12-31' }, '2026-01-01')
    // 10,000 / 365 days ≈ 27.4/day → 365 more takes ceil(13.3) = 14 days
    expect(p).toMatchObject({ status: 'active', recentPerDay: null, basis: 'lifetime', projectedDate: '2026-01-15', onTrack: true })
  })

  it('no gain in the latest gap: no projection, not on track', () => {
    const flat = snap({ capturedOn: '2026-01-11' })
    const p = goalPace([s1, flat], { metric: 'pokemonCaught', target: 11_000, targetDate: '2026-12-31' }, today)
    expect(p).toMatchObject({ status: 'active', recentPerDay: 0, projectedDate: null, daysAhead: null, onTrack: false })
  })

  it('works for distance (km) and other metrics', () => {
    const p = goalPace([s1, s2], { metric: 'totalXp', target: 51_000_000, targetDate: '2026-12-31' }, today)
    expect(p).toMatchObject({ status: 'active', recentPerDay: 10_000, remaining: 900_000, projectedDate: '2026-04-11' })
  })

  it('target date is the latest capture date: counts as one day left, not divide by zero', () => {
    const p = goalPace([s1, s2], { metric: 'pokemonCaught', target: 10_400, targetDate: '2026-01-11' }, '2026-01-11')
    expect(p).toMatchObject({ status: 'active', daysLeft: 1, neededPerDay: 100 })
  })

  it('already reached: first snapshot at or above the target and how many days early', () => {
    const s3 = snap({ capturedOn: '2026-01-20', pokemonCaught: 10_600, totalXp: 50_200_000 })
    const p = goalPace([s3, s1, s2], { metric: 'pokemonCaught', target: 10_300, targetDate: '2026-01-31' }, '2026-02-15')
    expect(p).toEqual({ status: 'reached', current: 10_600, target: 10_300, reachedOn: '2026-01-11', daysEarly: 20 })
  })

  it('reached after the target date: negative days early', () => {
    const p = goalPace([s1, s2], { metric: 'pokemonCaught', target: 10_300, targetDate: '2026-01-05' }, today)
    expect(p).toMatchObject({ status: 'reached', daysEarly: -6 })
  })

  it('target date passed and still short: missed', () => {
    const p = goalPace([s1, s2], { metric: 'pokemonCaught', target: 11_000, targetDate: '2026-01-10' }, today)
    expect(p).toEqual({ status: 'missed', current: 10_300, target: 11_000, shortBy: 700 })
  })

  it('target date is today: still active (an upload today could count)', () => {
    const p = goalPace([s1, s2], { metric: 'pokemonCaught', target: 11_000, targetDate: today }, today)
    expect(p?.status).toBe('active')
  })

  it('same-day re-uploads collapse to the reading with most XP', () => {
    const early = snap({ capturedOn: '2026-01-11', pokemonCaught: 10_100, totalXp: 50_050_000 })
    const p = goalPace([s1, early, s2], { metric: 'pokemonCaught', target: 11_000, targetDate: '2026-02-10' }, today)
    expect(p).toMatchObject({ current: 10_300, recentPerDay: 30 })
  })
})
