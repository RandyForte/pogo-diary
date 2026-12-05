// Stats derived from one trainer's snapshots. Pure; dates are ISO YYYY-MM-DD strings.
import type { SnapshotData } from './snapshot'

export const METRICS = ['distanceKm', 'pokemonCaught', 'pokestopsVisited', 'totalXp'] as const
export type Metric = (typeof METRICS)[number]
export type PerMetric<T> = Record<Metric, T>

const DAY_MS = 86_400_000
/** Whole days from one ISO date to another (UTC-based, so DST can't shift it) */
export const daysBetween = (fromIso: string, toIso: string) =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS)

/** A real calendar date in ISO YYYY-MM-DD form (rejects 2026-02-30, which Date.parse rolls over to March) */
export const isIsoDate = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v

/** Local time of day as HH:MM (24-hour) */
export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + Math.round(days) * DAY_MS).toISOString().slice(0, 10)

const perMetric = <T,>(f: (m: Metric) => T): PerMetric<T> =>
  Object.fromEntries(METRICS.map((m) => [m, f(m)])) as PerMetric<T>

// ── 4.1 Lifetime per-day rates ──────────────────────────────────────────────

export interface LifetimeRates {
  /** Days from start date to capture date (at least 1) */
  days: number
  perDay: PerMetric<number>
}

/** Lifetime average per day: each total ÷ days since the account's start date */
export const lifetimeRates = (s: SnapshotData): LifetimeRates => {
  const days = Math.max(1, daysBetween(s.startDate, s.capturedOn))
  return { days, perDay: perMetric((m) => s[m] / days) }
}

// ── 4.2 Intervals between consecutive snapshots ────────────────────────────

export interface Interval<S extends SnapshotData = SnapshotData> {
  from: S
  to: S
  days: number
  delta: PerMetric<number>
  perDay: PerMetric<number>
  /**
   * perDay ÷ the lifetime average as of the start of the interval ("3.1× your average").
   * null when that average is 0 (nothing to compare with).
   */
  vsLifetime: PerMetric<number | null>
}

/**
 * One snapshot per capture date, oldest first. If a date has several (re-uploads), keep the one with the most
 * total XP, i.e. the latest reading that day.
 */
export const onePerDay = <S extends SnapshotData>(snapshots: S[]): S[] => {
  const byDate = new Map<string, S>()
  for (const s of snapshots) {
    const cur = byDate.get(s.capturedOn)
    if (!cur || s.totalXp > cur.totalXp) byDate.set(s.capturedOn, s)
  }
  return [...byDate.values()].sort((a, b) => a.capturedOn.localeCompare(b.capturedOn))
}

/** Change between each pair of consecutive snapshots (same trainer), oldest first */
export const intervals = <S extends SnapshotData>(snapshots: S[]): Interval<S>[] => {
  const list = onePerDay(snapshots)
  return list.slice(1).map((to, i) => {
    const from = list[i]
    const days = daysBetween(from.capturedOn, to.capturedOn)
    const delta = perMetric((m) => to[m] - from[m])
    const perDay = perMetric((m) => delta[m] / days)
    const lifetime = lifetimeRates(from).perDay
    return { from, to, days, delta, perDay, vsLifetime: perMetric((m) => (lifetime[m] > 0 ? perDay[m] / lifetime[m] : null)) }
  })
}

// ── 4.3 Best / worst interval per metric ───────────────────────────────────

export interface BestWorst<S extends SnapshotData = SnapshotData> {
  best: Interval<S>
  worst: Interval<S>
}

/**
 * Highest and lowest per-day rate for each metric (null when there are no intervals).
 * Ties go to the earlier interval. With a single interval, best and worst are the same.
 */
export const bestWorst = <S extends SnapshotData>(list: Interval<S>[]): PerMetric<BestWorst<S> | null> =>
  perMetric((m) => {
    if (list.length === 0) return null
    let best = list[0]
    let worst = list[0]
    for (const iv of list.slice(1)) {
      if (iv.perDay[m] > best.perDay[m]) best = iv
      if (iv.perDay[m] < worst.perDay[m]) worst = iv
    }
    return { best, worst }
  })

// ── 4.4 XP pace → days to next level ───────────────────────────────────────

export type LevelEta =
  | { status: 'no-target' } // no XP bar on the screenshot (e.g. older level-50 screens)
  | { status: 'xp-done'; level: number } // XP already covers it; only the level-up tasks remain
  | { status: 'no-pace'; level: number; remainingXp: number } // not earning XP
  | {
      status: 'eta'
      level: number
      remainingXp: number
      xpPerDay: number
      /** Which rate was used: the most recent interval, or the lifetime average if there is only one snapshot */
      basis: 'recent' | 'lifetime'
      days: number
      /** Estimated date of reaching the XP for the next level */
      date: string
    }

/**
 * Days until the next level's XP, at the most recent interval's XP rate (lifetime average if there's only one
 * snapshot). Uses the "current / needed" XP bar from the latest snapshot rather than a hard-coded level table.
 */
export const levelEta = (snapshots: SnapshotData[]): LevelEta | null => {
  const list = onePerDay(snapshots)
  const latest = list[list.length - 1]
  if (!latest) return null
  if (!latest.levelXp) return { status: 'no-target' }
  const remainingXp = latest.levelXp.required - latest.levelXp.current
  if (remainingXp <= 0) return { status: 'xp-done', level: latest.level + 1 }

  const ivs = intervals(list)
  const recent = ivs[ivs.length - 1]
  const basis = recent ? 'recent' : 'lifetime'
  const xpPerDay = recent ? recent.perDay.totalXp : lifetimeRates(latest).perDay.totalXp
  if (!(xpPerDay > 0)) return { status: 'no-pace', level: latest.level + 1, remainingXp }

  const days = Math.ceil(remainingXp / xpPerDay)
  return { status: 'eta', level: latest.level + 1, remainingXp, xpPerDay, basis, days, date: addDays(latest.capturedOn, days) }
}

// ── 10c.3 Busy days: first vs last upload of one day ───────────────────────

export interface BusyDay<S extends SnapshotData = SnapshotData> {
  date: string
  first: S
  last: S
  uploads: number
  /** Hours between the first and last upload; null unless both have a time */
  hours: number | null
  delta: PerMetric<number>
  /** delta ÷ hours; null without hours */
  perHour: PerMetric<number> | null
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/**
 * Days with two or more uploads, newest first. Within a day, readings are ordered by total XP (it only goes up,
 * so this works without times too), ties by time.
 */
export const busyDays = <S extends SnapshotData>(snapshots: S[]): BusyDay<S>[] => {
  const byDate = new Map<string, S[]>()
  for (const s of snapshots) byDate.set(s.capturedOn, [...(byDate.get(s.capturedOn) ?? []), s])
  return [...byDate.entries()]
    .filter(([, list]) => list.length > 1)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => {
      const sorted = [...list].sort((a, b) => a.totalXp - b.totalXp || (a.capturedTime ?? '').localeCompare(b.capturedTime ?? ''))
      const first = sorted[0]
      const last = sorted[sorted.length - 1]
      const mins = first.capturedTime && last.capturedTime ? minutes(last.capturedTime) - minutes(first.capturedTime) : null
      const hours = mins !== null && mins > 0 ? mins / 60 : null
      const delta = perMetric((m) => last[m] - first[m])
      return { date, first, last, uploads: list.length, hours, delta, perHour: hours ? perMetric((m) => delta[m] / hours) : null }
    })
}
