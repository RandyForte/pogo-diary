import { describe, it, expect, beforeEach } from 'vitest'
import { listSnapshots, addSnapshot, updateSnapshot, deleteSnapshot, clearSnapshots, putSnapshots } from './storage'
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
