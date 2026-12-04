// Export / import of all snapshots as a JSON file. Pure: building, validating and merging; no DOM or storage.
import { type Snapshot, trainerKey } from './snapshot'
import { isIsoDate } from './stats'

export const BACKUP_APP = 'pogo-diary'
export const BACKUP_VERSION = 1

export interface Backup {
  app: typeof BACKUP_APP
  version: number
  exportedAt: string
  snapshots: Snapshot[]
}

export const buildBackup = (snapshots: Snapshot[], now = new Date()): Backup => ({
  app: BACKUP_APP,
  version: BACKUP_VERSION,
  exportedAt: now.toISOString(),
  snapshots: [...snapshots].sort(
    (a, b) => trainerKey(a.trainerName).localeCompare(trainerKey(b.trainerName)) || a.capturedOn.localeCompare(b.capturedOn),
  ),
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
    startDate: s.startDate,
    level: s.level,
    levelXp: xp ? { current: xp.current as number, required: xp.required as number } : null,
    distanceKm: s.distanceKm,
    pokemonCaught: s.pokemonCaught,
    pokestopsVisited: s.pokestopsVisited,
    totalXp: s.totalXp,
  }
}

export type ParsedBackup = { ok: true; snapshots: Snapshot[]; invalid: number } | { ok: false; error: string }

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
  return { ok: true, snapshots, invalid: b.snapshots.length - snapshots.length }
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
