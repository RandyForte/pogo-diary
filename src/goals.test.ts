import { describe, it, expect } from 'vitest'
import type { SnapshotData } from './snapshot'
import { goalPace, goalsForTrainer, goalInDisplayUnit, goalFromForm, goalFormFromGoal, goalProgress, type GoalData } from './goals'
import { KM_PER_MILE } from './parse'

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

const goal = (over: Partial<GoalData> = {}): GoalData => ({
  trainerName: 'Ash',
  metric: 'pokemonCaught',
  target: 11_000,
  targetDate: '2026-02-10',
  createdOn: '2026-01-01',
  ...over,
})

describe('goalPace for level goals', () => {
  const lvl = (level: number, target: number) => ({ metric: 'totalXp' as const, target, targetDate: '2027-01-01', level })
  it('reached only when a screenshot shows the level', () => {
    const at = snap({ capturedOn: '2026-01-20', level: 46, totalXp: 50_200_000 })
    expect(goalPace([s1, s2, at], lvl(46, 8_153_000), today)).toMatchObject({ status: 'reached', reachedOn: '2026-01-20' })
  })

  it('XP there but the level not shown (research, or an old-curve screenshot) → xp-reached', () => {
    expect(goalPace([s1, s2], lvl(72, 50_000_000), today)).toEqual({ status: 'xp-reached', current: 50_100_000, target: 50_000_000 })
  })

  it('otherwise paced like any XP goal', () => {
    expect(goalPace([s1, s2], lvl(73, 112_103_000), today)).toMatchObject({ status: 'active', remaining: 62_003_000 })
  })
})

describe('goalsForTrainer', () => {
  it('matches trainer names case-insensitively, soonest target date first', () => {
    const goals = [goal({ targetDate: '2026-12-31' }), goal({ trainerName: 'Misty' }), goal({ trainerName: 'ASH ', targetDate: '2026-03-01' })]
    expect(goalsForTrainer(goals, 'ash').map((g) => g.targetDate)).toEqual(['2026-03-01', '2026-12-31'])
  })
})

describe('goalInDisplayUnit', () => {
  it('converts only distance targets', () => {
    expect(goalInDisplayUnit(goal({ metric: 'distanceKm', target: KM_PER_MILE * 100 }), 'mi').target).toBeCloseTo(100)
    expect(goalInDisplayUnit(goal(), 'mi').target).toBe(11_000)
    expect(goalInDisplayUnit(goal({ metric: 'distanceKm', target: 5 }), 'km').target).toBe(5)
  })
})

describe('goal form', () => {
  it('reads targets with separators; distances in the chosen unit, stored in km', () => {
    expect(goalFromForm({ metric: 'pokemonCaught', target: '100,000', targetDate: '2026-12-31' })).toEqual({
      data: { metric: 'pokemonCaught', target: 100_000, targetDate: '2026-12-31' },
      errors: null,
    })
    const mi = goalFromForm({ metric: 'distanceKm', target: '1,000.5', targetDate: '2026-12-31' }, 'mi')
    expect(mi.data?.target).toBeCloseTo(1000.5 * KM_PER_MILE)
  })

  it('reports missing and invalid values', () => {
    expect(goalFromForm({ metric: 'pokemonCaught', target: '', targetDate: '' }).errors).toEqual({ target: 'Required', targetDate: 'Required' })
    expect(goalFromForm({ metric: 'totalXp', target: '1.5', targetDate: '2026-02-30' }).errors).toEqual({
      target: 'Not a whole number',
      targetDate: 'Not a valid date',
    })
    expect(goalFromForm({ metric: 'distanceKm', target: 'far', targetDate: '2026-12-31' }).errors).toEqual({ target: 'Not a distance' })
    expect(goalFromForm({ metric: 'pokemonCaught', target: '0', targetDate: '2026-12-31' }).errors).toEqual({ target: 'Must be more than 0' })
  })

  it('level goals become total-XP goals with the level kept (current XP curve)', () => {
    expect(goalFromForm({ metric: 'level', target: '70', targetDate: '2027-06-30' })).toEqual({
      data: { metric: 'totalXp', target: 85_853_000, targetDate: '2027-06-30', level: 70 },
      errors: null,
    })
    expect(goalFromForm({ metric: 'level', target: '81', targetDate: '2027-06-30' }).errors).toEqual({ target: 'Must be 2–80' })
    expect(goalFromForm({ metric: 'level', target: '1', targetDate: '2027-06-30' }).errors).toEqual({ target: 'Must be 2–80' })
    expect(goalFormFromGoal({ metric: 'totalXp', target: 85_853_000, targetDate: '2027-06-30', level: 70 })).toEqual({
      metric: 'level',
      target: '70',
      targetDate: '2027-06-30',
    })
  })

  it('round-trips a goal through the form, distance shown in the display unit', () => {
    expect(goalFormFromGoal(goal())).toEqual({ metric: 'pokemonCaught', target: '11000', targetDate: '2026-02-10' })
    expect(goalFormFromGoal(goal({ metric: 'distanceKm', target: KM_PER_MILE * 250 }), 'mi').target).toBe('250')
  })
})

describe('goalProgress', () => {
  it('measures from the reading on or before the day the goal was set', () => {
    const s3 = snap({ capturedOn: '2026-01-21', pokemonCaught: 10_500, totalXp: 50_200_000 })
    // set on 01-15 → starts from s2 (10,300 on 01-11); 200 of 700 done
    expect(goalProgress([s1, s2, s3], goal({ createdOn: '2026-01-15' }))).toEqual({
      start: 10_300,
      startDate: '2026-01-11',
      current: 10_500,
      fraction: 200 / 700,
    })
  })

  it('goal set before the first reading starts from the first reading', () => {
    expect(goalProgress([s1, s2], goal({ createdOn: '2025-06-01' }))).toMatchObject({ start: 10_000, fraction: 300 / 1000 })
  })

  it('full once reached; empty with no snapshots', () => {
    expect(goalProgress([s1, s2], goal({ target: 10_200 }))?.fraction).toBe(1)
    expect(goalProgress([], goal())).toBeNull()
  })
})
