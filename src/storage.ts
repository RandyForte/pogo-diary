// Snapshot persistence in IndexedDB (via idb-keyval). Data never leaves the device.
import { createStore, get, set, del, values, clear, type UseStore } from 'idb-keyval'
import type { Snapshot, SnapshotData } from './snapshot'

let store: UseStore | null = null
/** Created lazily so importing this module doesn't touch IndexedDB */
const db = () => (store ??= createStore('pogo-diary', 'snapshots'))

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

/** All snapshots, in no particular order */
export const listSnapshots = (): Promise<Snapshot[]> => values<Snapshot>(db())

/** Save a new snapshot; returns it with its id */
export const addSnapshot = async (data: SnapshotData): Promise<Snapshot> => {
  const snapshot: Snapshot = { ...data, id: newId(), createdAt: new Date().toISOString() }
  await set(snapshot.id, snapshot, db())
  return snapshot
}

/** Replace a saved snapshot's values, keeping its id and createdAt */
export const updateSnapshot = async (id: string, data: SnapshotData): Promise<Snapshot> => {
  const existing = await get<Snapshot>(id, db())
  if (!existing) throw new Error(`No snapshot with id ${id}`)
  const snapshot: Snapshot = { ...data, id, createdAt: existing.createdAt }
  await set(id, snapshot, db())
  return snapshot
}

export const deleteSnapshot = (id: string): Promise<void> => del(id, db())

/** Remove everything (used by tests now, settings later) */
export const clearSnapshots = (): Promise<void> => clear(db())
