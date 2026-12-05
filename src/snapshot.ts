// A confirmed reading of a profile screenshot, plus the pure logic around it: form values ↔ snapshot,
// grouping by trainer, and sanity warnings. No storage or UI here.
import { type ExtractedFields, MAX_LEVEL } from './extract'
import { parseNumber, parseDistance, fromKm, type DistanceUnit } from './parse'
import { daysBetween, isIsoDate, isTime } from './stats'

export interface SnapshotData {
  trainerName: string
  /** ISO date the screenshot was taken */
  capturedOn: string
  /** Local time it was taken, HH:MM; absent when unknown (older snapshots, screenshots without a time) */
  capturedTime?: string
  level: number
  levelXp: { current: number; required: number } | null
  distanceKm: number
  pokemonCaught: number
  pokestopsVisited: number
  totalXp: number
  /** ISO date the account was started */
  startDate: string
}

export interface Snapshot extends SnapshotData {
  id: string
  /** ISO timestamp the snapshot was first saved */
  createdAt: string
}

/** Everything the confirm form edits, as the strings the inputs hold */
export interface FormValues {
  trainerName: string
  capturedOn: string
  /** HH:MM or empty */
  capturedTime: string
  level: string
  levelXpCurrent: string
  levelXpRequired: string
  distanceKm: string
  pokemonCaught: string
  pokestopsVisited: string
  totalXp: string
  startDate: string
}

export type FormErrors = Partial<Record<keyof FormValues, string>>

/** Today's date in the user's time zone, as ISO YYYY-MM-DD */
export const todayIso = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

const str = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : String(v))
/** Distance input text in the display unit (miles rounded to 0.1, as the game shows) */
const distStr = (km: number | null, unit: DistanceUnit) =>
  km === null ? '' : unit === 'km' ? String(km) : String(Math.round(fromKm(km, unit) * 10) / 10)

/** Pre-fill the form from OCR results; captured-on defaults to today, time to blank */
export const formFromFields = (
  f: ExtractedFields,
  capturedOn = todayIso(),
  unit: DistanceUnit = 'km',
  capturedTime = '',
): FormValues => ({
  trainerName: f.trainerName ?? '',
  capturedOn,
  capturedTime,
  level: str(f.level),
  levelXpCurrent: str(f.levelXp?.current),
  levelXpRequired: str(f.levelXp?.required),
  distanceKm: distStr(f.distanceKm, unit),
  pokemonCaught: str(f.pokemonCaught),
  pokestopsVisited: str(f.pokestopsVisited),
  totalXp: str(f.totalXp),
  startDate: f.startDate ?? '',
})

/** Fill the form from a saved snapshot, for editing */
export const formFromSnapshot = (s: SnapshotData, unit: DistanceUnit = 'km'): FormValues => ({
  trainerName: s.trainerName,
  capturedOn: s.capturedOn,
  capturedTime: s.capturedTime ?? '',
  level: str(s.level),
  levelXpCurrent: str(s.levelXp?.current),
  levelXpRequired: str(s.levelXp?.required),
  distanceKm: distStr(s.distanceKm, unit),
  pokemonCaught: str(s.pokemonCaught),
  pokestopsVisited: str(s.pokestopsVisited),
  totalXp: str(s.totalXp),
  startDate: s.startDate,
})


/**
 * Validate form values. Numbers may be typed with thousands separators ("60,733").
 * Level XP is optional (not shown from level 50) but both parts go together.
 */
export const snapshotFromForm = (
  v: FormValues,
  /** Unit of the distance input when no unit is typed; the result is always km */
  unit: DistanceUnit = 'km',
): { data: SnapshotData; errors: null } | { data: null; errors: FormErrors } => {
  const errors: FormErrors = {}
  const required = 'Required'

  const trainerName = v.trainerName.trim()
  if (!trainerName) errors.trainerName = required

  const date = (key: 'capturedOn' | 'startDate') => {
    const s = v[key].trim()
    if (!s) errors[key] = required
    else if (!isIsoDate(s)) errors[key] = 'Not a valid date'
    return s
  }
  const capturedOn = date('capturedOn')
  const startDate = date('startDate')
  const capturedTime = (v.capturedTime ?? '').trim()
  if (capturedTime && !isTime(capturedTime)) errors.capturedTime = 'Not a valid time'

  const int = (key: 'level' | 'pokemonCaught' | 'pokestopsVisited' | 'totalXp' | 'levelXpCurrent' | 'levelXpRequired', optional = false) => {
    const s = v[key].trim()
    if (!s) {
      if (!optional) errors[key] = required
      return null
    }
    const n = parseNumber(s)
    if (n === null) errors[key] = 'Not a whole number'
    return n
  }
  const level = int('level')
  if (level !== null && (level < 1 || level > MAX_LEVEL)) errors.level = `Must be 1–${MAX_LEVEL}`
  const pokemonCaught = int('pokemonCaught')
  const pokestopsVisited = int('pokestopsVisited')
  const totalXp = int('totalXp')
  const xpCurrent = int('levelXpCurrent', true)
  const xpRequired = int('levelXpRequired', true)
  if ((xpCurrent === null) !== (xpRequired === null) && !errors.levelXpCurrent && !errors.levelXpRequired) {
    errors[xpCurrent === null ? 'levelXpCurrent' : 'levelXpRequired'] = 'Fill in both, or neither'
  }

  let distanceKm: number | null = null
  const d = v.distanceKm.trim()
  if (!d) errors.distanceKm = required
  else if ((distanceKm = parseDistance(d, unit)) === null) errors.distanceKm = 'Not a distance'

  if (Object.keys(errors).length > 0) return { data: null, errors }
  return {
    data: {
      trainerName,
      capturedOn,
      ...(capturedTime ? { capturedTime } : {}),
      level: level!,
      levelXp: xpCurrent !== null && xpRequired !== null ? { current: xpCurrent, required: xpRequired } : null,
      distanceKm: distanceKm!,
      pokemonCaught: pokemonCaught!,
      pokestopsVisited: pokestopsVisited!,
      totalXp: totalXp!,
      startDate,
    },
    errors: null,
  }
}

/** Oldest first: by date, then time (no time sorts first within its day) */
export const byCapture = (a: SnapshotData, b: SnapshotData) =>
  a.capturedOn.localeCompare(b.capturedOn) || (a.capturedTime ?? '').localeCompare(b.capturedTime ?? '')

/** Trainer names are compared case-insensitively (OCR and typing vary) */
export const trainerKey = (name: string) => name.trim().toLowerCase()

/** Group snapshots by trainer (case-insensitive), each group oldest → newest; groups ordered by name */
export const groupByTrainer = <T extends SnapshotData>(snapshots: T[]): { trainerName: string; snapshots: T[] }[] => {
  const groups = new Map<string, T[]>()
  for (const s of snapshots) {
    const k = trainerKey(s.trainerName)
    groups.set(k, [...(groups.get(k) ?? []), s])
  }
  return [...groups.values()]
    .map((list) => {
      const sorted = [...list].sort(byCapture)
      // Display the most recently used spelling
      return { trainerName: sorted[sorted.length - 1].trainerName, snapshots: sorted }
    })
    .sort((a, b) => a.trainerName.localeCompare(b.trainerName, undefined, { sensitivity: 'base' }))
}

/** Totals that only ever go up */
const TOTALS = [
  { key: 'distanceKm', label: 'Distance walked', perDayMax: 200 },
  { key: 'pokemonCaught', label: 'Pokémon caught', perDayMax: 10_000 },
  { key: 'pokestopsVisited', label: 'PokéStops visited', perDayMax: 5_000 },
  { key: 'totalXp', label: 'Total XP', perDayMax: 20_000_000 },
] as const

/**
 * Things that look wrong but may be legitimate (or an OCR slip the user should double-check).
 * Compared against the same trainer's other snapshots; never blocks saving.
 * `others` should exclude the snapshot being edited.
 */
export const sanityWarnings = (draft: SnapshotData, others: SnapshotData[], today = todayIso()): string[] => {
  const warnings: string[] = []
  if (draft.capturedOn > today) warnings.push(`Captured-on date ${draft.capturedOn} is in the future.`)
  if (draft.capturedOn < draft.startDate)
    warnings.push(`Captured-on date ${draft.capturedOn} is before the start date ${draft.startDate}.`)

  const same = others.filter((o) => trainerKey(o.trainerName) === trainerKey(draft.trainerName))
  if (same.length === 0) return warnings

  // Several uploads a day are fine (start and end of a busy day) as long as their times differ
  const sameMoment = same.find(
    (o) => o.capturedOn === draft.capturedOn && (!o.capturedTime || !draft.capturedTime || o.capturedTime === draft.capturedTime),
  )
  if (sameMoment)
    warnings.push(
      `There is already a snapshot for ${draft.trainerName} on ${draft.capturedOn}${sameMoment.capturedTime ? ` at ${sameMoment.capturedTime}` : ''}.${draft.capturedTime && sameMoment.capturedTime ? '' : ' Add the time to keep both.'}`,
    )

  const starts = [...new Set(same.map((o) => o.startDate))]
  if (!starts.includes(draft.startDate))
    warnings.push(`Start date ${draft.startDate} differs from earlier snapshots (${starts.join(', ')}).`)

  const sorted = [...same].sort((a, b) => a.capturedOn.localeCompare(b.capturedOn))
  const prev = sorted.filter((o) => o.capturedOn < draft.capturedOn).pop()
  const next = sorted.find((o) => o.capturedOn > draft.capturedOn)

  for (const { key, label, perDayMax } of TOTALS) {
    if (prev && draft[key] < prev[key])
      warnings.push(`${label} went down since ${prev.capturedOn} (${prev[key].toLocaleString()} → ${draft[key].toLocaleString()}).`)
    if (next && draft[key] > next[key])
      warnings.push(`${label} is higher than the later snapshot on ${next.capturedOn} (${next[key].toLocaleString()}).`)
    if (prev && draft[key] > prev[key]) {
      const days = Math.max(1, daysBetween(prev.capturedOn, draft.capturedOn))
      const perDay = (draft[key] - prev[key]) / days
      if (perDay > perDayMax)
        warnings.push(
          `${label} rose ${Math.round(perDay).toLocaleString()}/day since ${prev.capturedOn}, which seems implausible.`,
        )
    }
  }
  if (prev && draft.level < prev.level) warnings.push(`Level went down since ${prev.capturedOn} (${prev.level} → ${draft.level}).`)
  return warnings
}

// ── 10c.1 Trainer name suggestion ──────────────────────────────────────────

/** Edit distance (insertions, deletions, substitutions) */
export const editDistance = (a: string, b: string): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/** OCR slips allowed when matching a saved name: 1 for short names, 2 from 8 letters */
const slips = (name: string) => (name.length >= 8 ? 2 : 1)

export interface NameSuggestion {
  name: string
  /** Why the name differs from what OCR read; null when it's OCR's own reading */
  reason: 'saved-trainer' | 'matched-saved' | null
}

/**
 * Trainer name for the confirm form. OCR found nothing → the most recently updated saved trainer. OCR's reading
 * equals a saved name ignoring case, or is within an OCR slip or two of exactly one saved name → that saved
 * spelling. Otherwise OCR's reading (a new trainer).
 */
export const suggestTrainerName = (ocrName: string | null, saved: SnapshotData[]): NameSuggestion => {
  const groups = groupByTrainer(saved)
  if (!ocrName?.trim()) {
    const latest = [...saved].sort(byCapture).pop()
    if (!latest) return { name: '', reason: null }
    const group = groups.find((g) => trainerKey(g.trainerName) === trainerKey(latest.trainerName))!
    return { name: group.trainerName, reason: 'saved-trainer' }
  }
  const key = trainerKey(ocrName)
  const exact = groups.find((g) => trainerKey(g.trainerName) === key)
  if (exact) return { name: exact.trainerName, reason: exact.trainerName === ocrName.trim() ? null : 'matched-saved' }
  const close = groups.filter((g) => editDistance(trainerKey(g.trainerName), key) <= slips(key))
  if (close.length === 1) return { name: close[0].trainerName, reason: 'matched-saved' }
  return { name: ocrName.trim(), reason: null }
}

/** Saved trainer names (latest spelling of each), for suggestions in the name field */
export const savedTrainerNames = (saved: SnapshotData[]) => groupByTrainer(saved).map((g) => g.trainerName)
