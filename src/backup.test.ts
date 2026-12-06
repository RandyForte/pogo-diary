import { describe, it, expect } from 'vitest'
import type { Snapshot } from './snapshot'
import type { Goal } from './goals'
import { buildBackup, backupFileName, parseBackup, mergeBackup, mergeGoals, mergeEvents, validSnapshot, validGoal, validEvent } from './backup'
import type { GameEvent } from './events'

const s = (over: Partial<Snapshot> = {}): Snapshot => ({
  id: 'a',
  createdAt: '2026-01-01T10:00:00.000Z',
  trainerName: 'Ash',
  capturedOn: '2026-01-01',
  level: 45,
  levelXp: { current: 1, required: 2 },
  distanceKm: 1000,
  pokemonCaught: 10_000,
  pokestopsVisited: 5_000,
  totalXp: 50_000_000,
  startDate: '2025-01-01',
  ...over,
})

const g = (over: Partial<Goal> = {}): Goal => ({
  id: 'g1',
  createdAt: '2026-01-01T10:00:00.000Z',
  trainerName: 'Ash',
  metric: 'pokemonCaught',
  target: 11_000,
  targetDate: '2026-06-30',
  createdOn: '2026-01-01',
  ...over,
})

const ev = (over: Partial<GameEvent> = {}): GameEvent => ({
  id: 'e1',
  createdAt: '2026-01-01T10:00:00.000Z',
  name: 'Community Day',
  startDate: '2026-01-18',
  endDate: '2026-01-18',
  ...over,
})

describe('build / parse round trip', () => {
  it('exports sorted by trainer then date, and parses back identically', () => {
    const list = [s({ id: 'b', capturedOn: '2026-01-08' }), s({ id: 'c', trainerName: 'alt' }), s()]
    const goals = [g({ id: 'g2', targetDate: '2026-12-31' }), g({ id: 'g3', trainerName: 'alt' }), g()]
    const events = [ev({ id: 'e2', startDate: '2026-07-11', endDate: '2026-07-12', name: 'GO Fest' }), ev()]
    const backup = buildBackup(list, goals, events, new Date('2026-12-04T12:00:00Z'))
    expect(backup).toMatchObject({ app: 'pogo-diary', version: 3, exportedAt: '2026-12-04T12:00:00.000Z' })
    expect(backup.snapshots.map((x) => x.id)).toEqual(['c', 'a', 'b'])
    expect(backup.goals.map((x) => x.id)).toEqual(['g3', 'g1', 'g2'])
    expect(backup.events.map((x) => x.id)).toEqual(['e1', 'e2'])
    expect(parseBackup(JSON.stringify(backup))).toEqual({
      ok: true,
      snapshots: backup.snapshots,
      goals: backup.goals,
      events: backup.events,
      invalid: 0,
    })
  })

  it('still reads version 1 (snapshots only) and version 2 (no events) files', () => {
    const v1 = { app: 'pogo-diary', version: 1, exportedAt: '2026-12-04T12:00:00.000Z', snapshots: [s()] }
    expect(parseBackup(JSON.stringify(v1))).toEqual({ ok: true, snapshots: [s()], goals: [], events: [], invalid: 0 })
    const v2 = { ...v1, version: 2, goals: [g()] }
    expect(parseBackup(JSON.stringify(v2))).toEqual({ ok: true, snapshots: [s()], goals: [g()], events: [], invalid: 0 })
  })

  it('file name uses the local date', () => {
    expect(backupFileName(new Date(2026, 11, 4, 23, 30))).toBe('pogo-diary-2026-12-04.json')
  })
})

describe('parseBackup errors', () => {
  it.each([
    ['not json', 'This file is not valid JSON.'],
    ['[]', 'This is not a PoGo Diary backup file.'],
    ['{"app":"other","version":1,"snapshots":[]}', 'This is not a PoGo Diary backup file.'],
    ['{"app":"pogo-diary","version":1}', 'This is not a PoGo Diary backup file.'],
    ['{"app":"pogo-diary","version":4,"snapshots":[]}', 'This backup was made by a newer version of PoGo Diary.'],
  ])('%s', (text, error) => {
    expect(parseBackup(text)).toEqual({ ok: false, error })
  })

  it('skips and counts invalid records', () => {
    const text = JSON.stringify({ app: 'pogo-diary', version: 1, snapshots: [s(), { id: 'x' }, s({ id: 'y', capturedOn: '2026-02-30' }), null] })
    const r = parseBackup(text)
    expect(r).toEqual({ ok: true, snapshots: [s()], goals: [], events: [], invalid: 3 })
  })

  it('skips and counts invalid goals too', () => {
    const text = JSON.stringify({ app: 'pogo-diary', version: 2, snapshots: [s()], goals: [g(), g({ id: 'x', metric: 'eggs' as never })] })
    expect(parseBackup(text)).toEqual({ ok: true, snapshots: [s()], goals: [g()], events: [], invalid: 1 })
  })

  it('skips and counts invalid events too', () => {
    const text = JSON.stringify({ app: 'pogo-diary', version: 3, snapshots: [], goals: [], events: [ev(), ev({ id: 'x', endDate: '2026-01-01' })] })
    expect(parseBackup(text)).toEqual({ ok: true, snapshots: [], goals: [], events: [ev()], invalid: 1 })
  })
})

describe('validSnapshot', () => {
  it('drops unknown keys, trims the name, fills a missing createdAt, allows no level XP', () => {
    const { createdAt: _c, ...noCreated } = s({ trainerName: ' Ash ', levelXp: null })
    expect(validSnapshot({ ...noCreated, extra: 1 })).toEqual({ ...s({ levelXp: null }), createdAt: '1970-01-01T00:00:00.000Z' })
  })

  it.each([
    ['negative total', { pokemonCaught: -1 }],
    ['string number', { totalXp: '5' }],
    ['empty name', { trainerName: '  ' }],
    ['bad level XP', { levelXp: { current: 1 } }],
    ['bad date', { startDate: '7/14/2016' }],
  ])('rejects %s', (_name, over) => {
    expect(validSnapshot({ ...s(), ...over })).toBeNull()
  })
})

describe('mergeBackup', () => {
  it('adds new snapshots, skips same id and same reading, never overwrites', () => {
    const existing = [s()]
    const incoming = [
      s({ pokemonCaught: 1 }), // same id → skip (existing wins)
      s({ id: 'other-id' }), // same trainer/day/XP → skip
      s({ id: 'n1', capturedOn: '2026-01-08', totalXp: 51_000_000 }),
      s({ id: 'n1', capturedOn: '2026-01-09', totalXp: 52_000_000 }), // duplicate id within the file
      s({ id: 'n2', trainerName: 'ASH', capturedOn: '2026-01-08', totalXp: 51_000_000 }), // same reading, different case
    ]
    const r = mergeBackup(existing, incoming)
    expect(r.toAdd.map((x) => x.id)).toEqual(['n1'])
    expect(r.duplicates).toBe(4)
  })

  it('importing into an empty diary adds everything', () => {
    expect(mergeBackup([], [s(), s({ id: 'b', capturedOn: '2026-01-08' })]).toAdd).toHaveLength(2)
  })
})

describe('validGoal', () => {
  it('drops unknown keys, trims the name, fills a missing createdAt', () => {
    const { createdAt: _c, ...noCreated } = g({ trainerName: ' Ash ' })
    expect(validGoal({ ...noCreated, extra: 1 })).toEqual({ ...g(), createdAt: '1970-01-01T00:00:00.000Z' })
  })

  it('keeps the level of a level goal, drops a bad one', () => {
    expect(validGoal({ ...g({ metric: 'totalXp', target: 85_853_000 }), level: 70 })).toEqual({ ...g({ metric: 'totalXp', target: 85_853_000 }), level: 70 })
    expect(validGoal({ ...g({ metric: 'totalXp' }), level: 99 })).not.toHaveProperty('level')
    expect(validGoal({ ...g(), level: 70 })).not.toHaveProperty('level') // only on XP goals
  })

  it.each([
    ['unknown metric', { metric: 'eggsHatched' }],
    ['zero target', { target: 0 }],
    ['string target', { target: '100' }],
    ['bad target date', { targetDate: '2026-02-30' }],
    ['missing createdOn', { createdOn: undefined }],
    ['empty name', { trainerName: '' }],
  ])('rejects %s', (_name, over) => {
    expect(validGoal({ ...g(), ...over })).toBeNull()
  })
})

describe('mergeGoals', () => {
  it('skips same id and the same goal (trainer case ignored), never overwrites', () => {
    const r = mergeGoals([g()], [
      g({ target: 1 }), // same id
      g({ id: 'other', trainerName: 'ASH' }), // same goal
      g({ id: 'n1', metric: 'distanceKm', target: 1500 }),
    ])
    expect(r.toAdd.map((x) => x.id)).toEqual(['n1'])
    expect(r.duplicates).toBe(2)
  })
})

describe('validEvent', () => {
  it('drops unknown keys, trims the name, fills a missing createdAt', () => {
    const { createdAt: _c, ...noCreated } = ev({ name: ' Community Day ' })
    expect(validEvent({ ...noCreated, extra: 1 })).toEqual({ ...ev(), createdAt: '1970-01-01T00:00:00.000Z' })
  })

  it.each([
    ['empty name', { name: ' ' }],
    ['bad start', { startDate: '18/01/2026' }],
    ['end before start', { endDate: '2026-01-17' }],
    ['no id', { id: '' }],
  ])('rejects %s', (_name, over) => {
    expect(validEvent({ ...ev(), ...over })).toBeNull()
  })
})

describe('mergeEvents', () => {
  it('skips same id and the same event (name case ignored)', () => {
    const r = mergeEvents([ev()], [ev({ name: 'x' }), ev({ id: 'o', name: 'community day' }), ev({ id: 'n', startDate: '2026-02-15', endDate: '2026-02-15' })])
    expect(r.toAdd.map((x) => x.id)).toEqual(['n'])
    expect(r.duplicates).toBe(2)
  })
})
