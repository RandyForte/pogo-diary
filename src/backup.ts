// Export / import of all snapshots and goals as a JSON file. Pure: building, validating and merging; no DOM or storage.
// Version 1 = snapshots only; 2 adds goals; 3 adds events. Older files are still read (missing lists = empty).
import { type Snapshot, trainerKey, byCapture } from './snapshot'
import type { Goal } from './goals'
import type { GameEvent } from './events'
import { METRICS, isIsoDate, isTime } from './stats'

export const BACKUP_APP = 'pogo-diary'
export const BACKUP_VERSION = 3

export interface Backup {
  app: typeof BACKUP_APP
  version: number
  exportedAt: string
  snapshots: Snapshot[]
  goals: Goal[]
  events: GameEvent[]
}

export const buildBackup = (snapshots: Snapshot[], goals: Goal[] = [], events: GameEvent[] = [], now = new Date()): Backup => ({
  app: BACKUP_APP,
  version: BACKUP_VERSION,
  exportedAt: now.toISOString(),
  snapshots: [...snapshots].sort(
    (a, b) => trainerKey(a.trainerName).localeCompare(trainerKey(b.trainerName)) || byCapture(a, b),
  ),
  goals: [...goals].sort(
    (a, b) => trainerKey(a.trainerName).localeCompare(trainerKey(b.trainerName)) || a.targetDate.localeCompare(b.targetDate),
  ),
  events: [...events].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name)),
})

/** Local date in the file name: pogo-diary-2026-12-04.json */
export const backupFileName = (now = new Date()) =>
  `pogo-diary-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

/** Shape check for one imported record; returns a clean Snapshot (unknown keys dropped) or null */
export const validSnapshot = (v: unknown): Snapshot | null => {
  if (!v || typeof v !== 'object') return null
  const s = v as Record<string, unknown>
  const xp = s.levelXp as Record<string, unknown> | null | undefined
  const levelXpOk = xp === null || xp === undefined || (typeof xp === 'object' && isNum(xp.current) && isNum(xp.required))
  if (
    typeof s.id !== 'string' ||
    !s.id ||
    typeof s.trainerName !== 'string' ||
    !s.trainerName.trim() ||
    !isIsoDate(s.capturedOn) ||
    !isIsoDate(s.startDate) ||
    !isNum(s.level) ||
    !isNum(s.distanceKm) ||
    !isNum(s.pokemonCaught) ||
    !isNum(s.pokestopsVisited) ||
    !isNum(s.totalXp) ||
    !levelXpOk
  )
    return null
  return {
    id: s.id,
    createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date(0).toISOString(),
    trainerName: s.trainerName.trim(),
    capturedOn: s.capturedOn,
    ...(isTime(s.capturedTime) ? { capturedTime: s.capturedTime } : {}),
    startDate: s.startDate,
    level: s.level,
    levelXp: xp ? { current: xp.current as number, required: xp.required as number } : null,
    distanceKm: s.distanceKm,
    pokemonCaught: s.pokemonCaught,
    pokestopsVisited: s.pokestopsVisited,
    totalXp: s.totalXp,
  }
}

/** Shape check for one imported goal; returns a clean Goal (unknown keys dropped) or null */
export const validGoal = (v: unknown): Goal | null => {
  if (!v || typeof v !== 'object') return null
  const g = v as Record<string, unknown>
  if (
    typeof g.id !== 'string' ||
    !g.id ||
    typeof g.trainerName !== 'string' ||
    !g.trainerName.trim() ||
    !METRICS.includes(g.metric as never) ||
    !isNum(g.target) ||
    !(g.target > 0) ||
    !isIsoDate(g.targetDate) ||
    !isIsoDate(g.createdOn)
  )
    return null
  return {
    id: g.id,
    createdAt: typeof g.createdAt === 'string' ? g.createdAt : new Date(0).toISOString(),
    trainerName: g.trainerName.trim(),
    metric: g.metric as Goal['metric'],
    target: g.target,
    targetDate: g.targetDate,
    createdOn: g.createdOn,
    ...(g.metric === 'totalXp' && Number.isInteger(g.level) && (g.level as number) >= 2 && (g.level as number) <= 80
      ? { level: g.level as number }
      : {}),
  }
}

/** Shape check for one imported event; returns a clean GameEvent or null */
export const validEvent = (v: unknown): GameEvent | null => {
  if (!v || typeof v !== 'object') return null
  const e = v as Record<string, unknown>
  if (
    typeof e.id !== 'string' ||
    !e.id ||
    typeof e.name !== 'string' ||
    !e.name.trim() ||
    !isIsoDate(e.startDate) ||
    !isIsoDate(e.endDate) ||
    e.endDate < e.startDate
  )
    return null
  return {
    id: e.id,
    createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date(0).toISOString(),
    name: e.name.trim(),
    startDate: e.startDate,
    endDate: e.endDate,
  }
}

export type ParsedBackup =
  | { ok: true; snapshots: Snapshot[]; goals: Goal[]; events: GameEvent[]; invalid: number }
  | { ok: false; error: string }

/** Parse a backup file's text. Bad records are counted and skipped; a bad file is an error. */
export const parseBackup = (text: string): ParsedBackup => {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' }
  }
  const b = json as Partial<Backup> | null
  if (!b || typeof b !== 'object' || b.app !== BACKUP_APP || !Array.isArray(b.snapshots))
    return { ok: false, error: 'This is not a PoGo Diary backup file.' }
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION)
    return { ok: false, error: 'This backup was made by a newer version of PoGo Diary.' }
  const snapshots = b.snapshots.map(validSnapshot).filter((s): s is Snapshot => s !== null)
  const rawGoals: unknown[] = Array.isArray(b.goals) ? b.goals : [] // version 1 files have none
  const goals = rawGoals.map(validGoal).filter((g): g is Goal => g !== null)
  const rawEvents: unknown[] = Array.isArray(b.events) ? b.events : [] // version 1–2 files have none
  const events = rawEvents.map(validEvent).filter((e): e is GameEvent => e !== null)
  const invalid = b.snapshots.length - snapshots.length + rawGoals.length - goals.length + rawEvents.length - events.length
  return { ok: true, snapshots, goals, events, invalid }
}

/** Same reading: same trainer, same day, same total XP (catches re-imports of snapshots saved separately) */
const readingKey = (s: Snapshot) => `${trainerKey(s.trainerName)}|${s.capturedOn}|${s.totalXp}`

/**
 * Which incoming snapshots to add. Duplicates are skipped: same id as an existing one (or earlier in the file),
 * or the same reading (trainer + day + total XP). Existing data is never overwritten.
 */
export const mergeBackup = (existing: Snapshot[], incoming: Snapshot[]): { toAdd: Snapshot[]; duplicates: number } => {
  const ids = new Set(existing.map((s) => s.id))
  const readings = new Set(existing.map(readingKey))
  const toAdd: Snapshot[] = []
  for (const s of incoming) {
    if (ids.has(s.id) || readings.has(readingKey(s))) continue
    ids.add(s.id)
    readings.add(readingKey(s))
    toAdd.push(s)
  }
  return { toAdd, duplicates: incoming.length - toAdd.length }
}

/** Same goal: same trainer, stat, target and date */
const goalKey = (g: Goal) => `${trainerKey(g.trainerName)}|${g.metric}|${g.target}|${g.targetDate}`

/** Which incoming goals to add: skips same id or same goal (see goalKey); never overwrites */
export const mergeGoals = (existing: Goal[], incoming: Goal[]): { toAdd: Goal[]; duplicates: number } => {
  const ids = new Set(existing.map((g) => g.id))
  const keys = new Set(existing.map(goalKey))
  const toAdd: Goal[] = []
  for (const g of incoming) {
    if (ids.has(g.id) || keys.has(goalKey(g))) continue
    ids.add(g.id)
    keys.add(goalKey(g))
    toAdd.push(g)
  }
  return { toAdd, duplicates: incoming.length - toAdd.length }
}

/** Same event: same name (case ignored) and dates */
const eventKey = (e: GameEvent) => `${e.name.trim().toLowerCase()}|${e.startDate}|${e.endDate}`

/** Which incoming events to add: skips same id or same event; never overwrites */
export const mergeEvents = (existing: GameEvent[], incoming: GameEvent[]): { toAdd: GameEvent[]; duplicates: number } => {
  const ids = new Set(existing.map((e) => e.id))
  const keys = new Set(existing.map(eventKey))
  const toAdd: GameEvent[] = []
  for (const e of incoming) {
    if (ids.has(e.id) || keys.has(eventKey(e))) continue
    ids.add(e.id)
    keys.add(eventKey(e))
    toAdd.push(e)
  }
  return { toAdd, duplicates: incoming.length - toAdd.length }
}
