// Snapshot persistence in IndexedDB (via idb-keyval). Data never leaves the device.
import { createStore, get, set, setMany, del, values, clear, type UseStore } from 'idb-keyval'
import type { Snapshot, SnapshotData } from './snapshot'
import type { Goal, GoalData } from './goals'
import type { GameEvent, EventData } from './events'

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

/** Store complete snapshots as-is (ids included), e.g. from a backup file */
export const putSnapshots = (snapshots: Snapshot[]): Promise<void> =>
  setMany(snapshots.map((s) => [s.id, s]), db())

export const deleteSnapshot = (id: string): Promise<void> => del(id, db())

/** Remove everything (used by tests now, settings later) */
export const clearSnapshots = (): Promise<void> => clear(db())

// ── Goals: their own database (idb-keyval opens a database without upgrades, so a second store in `pogo-diary`
// would never be created) ──

let goalStore: UseStore | null = null
const goalDb = () => (goalStore ??= createStore('pogo-diary-goals', 'goals'))

export const listGoals = (): Promise<Goal[]> => values<Goal>(goalDb())

export const addGoal = async (data: GoalData): Promise<Goal> => {
  const goal: Goal = { ...data, id: newId(), createdAt: new Date().toISOString() }
  await set(goal.id, goal, goalDb())
  return goal
}

/** Replace a goal's values, keeping its id, createdAt and createdOn (progress keeps its starting point) */
export const updateGoal = async (id: string, data: GoalData): Promise<Goal> => {
  const existing = await get<Goal>(id, goalDb())
  if (!existing) throw new Error(`No goal with id ${id}`)
  const goal: Goal = { ...data, id, createdAt: existing.createdAt, createdOn: existing.createdOn }
  await set(id, goal, goalDb())
  return goal
}

export const putGoals = (goals: Goal[]): Promise<void> => setMany(goals.map((g) => [g.id, g]), goalDb())

export const deleteGoal = (id: string): Promise<void> => del(id, goalDb())

export const clearGoals = (): Promise<void> => clear(goalDb())

// ── Events: their own database too ──

let eventStore: UseStore | null = null
const eventDb = () => (eventStore ??= createStore('pogo-diary-events', 'events'))

export const listEvents = (): Promise<GameEvent[]> => values<GameEvent>(eventDb())

export const addEvent = async (data: EventData): Promise<GameEvent> => {
  const event: GameEvent = { ...data, id: newId(), createdAt: new Date().toISOString() }
  await set(event.id, event, eventDb())
  return event
}

export const updateEvent = async (id: string, data: EventData): Promise<GameEvent> => {
  const existing = await get<GameEvent>(id, eventDb())
  if (!existing) throw new Error(`No event with id ${id}`)
  const event: GameEvent = { ...data, id, createdAt: existing.createdAt }
  await set(id, event, eventDb())
  return event
}

export const putEvents = (events: GameEvent[]): Promise<void> => setMany(events.map((e) => [e.id, e]), eventDb())

export const deleteEvent = (id: string): Promise<void> => del(id, eventDb())

export const clearEvents = (): Promise<void> => clear(eventDb())
