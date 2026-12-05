import { describe, it, expect, beforeEach } from 'vitest'
import { listSnapshots, addSnapshot, updateSnapshot, deleteSnapshot, clearSnapshots, putSnapshots, listGoals, addGoal, updateGoal, deleteGoal, putGoals, clearGoals, listEvents, addEvent, updateEvent, deleteEvent, putEvents, clearEvents } from './storage'
import type { GoalData } from './goals'
import type { SnapshotData } from './snapshot'

const data: SnapshotData = {
  trainerName: 'Lilyp101',
  capturedOn: '2025-07-20',
  level: 47,
  levelXp: { current: 39774767, required: 21000000 },
  distanceKm: 12592.1,
  pokemonCaught: 66369,
  pokestopsVisited: 11779,
  totalXp: 139774767,
  startDate: '2016-07-14',
}

describe('storage', () => {
  beforeEach(() => clearSnapshots())

  it('starts empty', async () => {
    expect(await listSnapshots()).toEqual([])
  })

  it('adds snapshots with an id and createdAt', async () => {
    const a = await addSnapshot(data)
    const b = await addSnapshot({ ...data, capturedOn: '2025-07-27' })
    expect(a.id).toBeTruthy()
    expect(a.id).not.toBe(b.id)
    expect(Date.parse(a.createdAt)).not.toBeNaN()
    expect((await listSnapshots()).map((s) => s.id).sort()).toEqual([a.id, b.id].sort())
  })

  it('updates in place, keeping id and createdAt', async () => {
    const a = await addSnapshot(data)
    const u = await updateSnapshot(a.id, { ...data, pokemonCaught: 70000 })
    expect(u).toEqual({ ...a, pokemonCaught: 70000 })
    expect(await listSnapshots()).toEqual([u])
  })

  it('refuses to update a snapshot that does not exist', async () => {
    await expect(updateSnapshot('nope', data)).rejects.toThrow('No snapshot with id nope')
  })

  it('deletes', async () => {
    const a = await addSnapshot(data)
    const b = await addSnapshot(data)
    await deleteSnapshot(a.id)
    expect(await listSnapshots()).toEqual([b])
  })

  it('puts complete snapshots with their own ids (import)', async () => {
    const a = { ...data, id: 'from-backup-1', createdAt: '2025-01-01T00:00:00.000Z' }
    const b = { ...data, id: 'from-backup-2', createdAt: '2025-01-02T00:00:00.000Z' }
    await putSnapshots([a, b])
    expect((await listSnapshots()).sort((x, y) => x.id.localeCompare(y.id))).toEqual([a, b])
  })
})

describe('goal storage', () => {
  const goal: GoalData = { trainerName: 'Lilyp101', metric: 'pokemonCaught', target: 70_000, targetDate: '2026-12-31', createdOn: '2025-07-20' }
  beforeEach(() => clearGoals())

  it('adds, lists and deletes goals, separately from snapshots', async () => {
    await clearSnapshots()
    const a = await addGoal(goal)
    const b = await addGoal({ ...goal, metric: 'distanceKm', target: 15_000 })
    expect(a.id).not.toBe(b.id)
    expect((await listGoals()).map((g) => g.id).sort()).toEqual([a.id, b.id].sort())
    expect(await listSnapshots()).toEqual([])
    await deleteGoal(a.id)
    expect(await listGoals()).toEqual([b])
  })

  it('updates in place, keeping id, createdAt and the day it was set', async () => {
    const a = await addGoal(goal)
    const u = await updateGoal(a.id, { ...goal, target: 80_000, createdOn: '2026-01-01' })
    expect(u).toEqual({ ...a, target: 80_000 })
    expect(await listGoals()).toEqual([u])
    await expect(updateGoal('nope', goal)).rejects.toThrow('No goal with id nope')
  })

  it('puts complete goals with their own ids (import)', async () => {
    const g = { ...goal, id: 'from-backup', createdAt: '2025-01-01T00:00:00.000Z' }
    await putGoals([g])
    expect(await listGoals()).toEqual([g])
  })
})

describe('event storage', () => {
  const cd = { name: 'Community Day', startDate: '2026-01-18', endDate: '2026-01-18' }
  beforeEach(() => clearEvents())

  it('adds, updates (keeping id and createdAt), deletes, and puts imported events', async () => {
    const a = await addEvent(cd)
    expect(await listEvents()).toEqual([a])
    const u = await updateEvent(a.id, { ...cd, endDate: '2026-01-19' })
    expect(u).toEqual({ ...a, endDate: '2026-01-19' })
    await expect(updateEvent('nope', cd)).rejects.toThrow('No event with id nope')
    await deleteEvent(a.id)
    expect(await listEvents()).toEqual([])
    const imported = { ...cd, id: 'e1', createdAt: '2026-01-01T00:00:00.000Z' }
    await putEvents([imported])
    expect(await listEvents()).toEqual([imported])
  })
})
