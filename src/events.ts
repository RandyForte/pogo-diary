// In-game events (Community Day, GO Fest, …) and how play during them compares with other days. Pure; dates are
// ISO YYYY-MM-DD strings, both ends inclusive. Events are game-wide, so they apply to every trainer.
import type { SnapshotData } from './snapshot'
import { type Interval, type PerMetric, METRICS, addDays, daysBetween, intervals, isIsoDate } from './stats'

export interface EventData {
  name: string
  startDate: string
  /** Last day of the event (same as startDate for a one-day event) */
  endDate: string
}

export interface GameEvent extends EventData {
  id: string
  /** ISO timestamp the event was first saved */
  createdAt: string
}

/** Presets fill in a name and a length; the user picks the start date */
export const EVENT_PRESETS = [
  { name: 'Community Day', days: 1 },
  { name: 'GO Fest', days: 2 },
  { name: 'Spotlight Hour', days: 1 },
] as const

/** End date for an event of `days` days starting on `start` */
export const presetEnd = (start: string, days: number) => addDays(start, days - 1)

/** Number of days an event covers (both ends inclusive) */
export const eventDays = (e: EventData) => daysBetween(e.startDate, e.endDate) + 1

/** Oldest first; ties by name */
export const sortEvents = <E extends EventData>(events: E[]): E[] =>
  [...events].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name))

// ── Form ────────────────────────────────────────────────────────────────────

export interface EventFormValues {
  name: string
  startDate: string
  /** Empty = one-day event */
  endDate: string
}
export type EventFormErrors = Partial<Record<keyof EventFormValues, string>>

/** Longest event accepted: catches a mistyped year (GO Fest is a weekend, seasons run ~3 months) */
export const MAX_EVENT_DAYS = 120

export const eventFormFromEvent = (e: EventData): EventFormValues => ({
  name: e.name,
  startDate: e.startDate,
  endDate: e.endDate === e.startDate ? '' : e.endDate,
})

export const eventFromForm = (v: EventFormValues): { data: EventData; errors: null } | { data: null; errors: EventFormErrors } => {
  const errors: EventFormErrors = {}
  const name = v.name.trim()
  if (!name) errors.name = 'Required'
  const startDate = v.startDate.trim()
  if (!startDate) errors.startDate = 'Required'
  else if (!isIsoDate(startDate)) errors.startDate = 'Not a valid date'
  const endText = v.endDate.trim()
  const endDate = endText || startDate
  if (endText && !isIsoDate(endText)) errors.endDate = 'Not a valid date'
  else if (!errors.startDate && startDate && endDate < startDate) errors.endDate = 'Before the start date'
  else if (!errors.startDate && startDate && daysBetween(startDate, endDate) + 1 > MAX_EVENT_DAYS)
    errors.endDate = `Longer than ${MAX_EVENT_DAYS} days`
  if (Object.keys(errors).length > 0) return { data: null, errors }
  return { data: { name, startDate, endDate }, errors: null }
}

// ── 10.3 Events vs other days ──────────────────────────────────────────────

/** Every day covered by any of the events */
export const eventDaySet = (events: EventData[]): Set<string> => {
  const days = new Set<string>()
  for (const e of events) for (let d = e.startDate; d <= e.endDate; d = addDays(d, 1)) days.add(d)
  return days
}

/**
 * Days of an interval: a gap from upload A to upload B covers A's day up to the day before B (play on B's day is
 * mostly after a morning screenshot, and counted in the next gap). So a one-day event is measured by uploading on
 * the event morning and the morning after.
 */
export const intervalDays = (iv: { from: { capturedOn: string }; to: { capturedOn: string } }): string[] => {
  const out: string[] = []
  for (let d = iv.from.capturedOn; d < iv.to.capturedOn; d = addDays(d, 1)) out.push(d)
  return out
}

/** Share of an interval's days that are event days, 0–1 */
export const eventShare = (iv: Interval, days: Set<string>) => {
  const all = intervalDays(iv)
  return all.length === 0 ? 0 : all.filter((d) => days.has(d)).length / all.length
}

/** An interval counts as "during events" when at least this share of its days are event days */
export const MOSTLY_EVENT = 0.5

export interface RateGroup {
  /** Time-weighted per-day rate: total gained ÷ total days */
  perDay: PerMetric<number>
  days: number
  intervals: number
}

export interface EventComparison {
  /** Gaps mostly inside events; null if none */
  during: RateGroup | null
  /** Gaps with no event days; null if none */
  other: RateGroup | null
  /** during ÷ other per metric; null when either side is missing or other is 0 */
  ratio: PerMetric<number | null>
  /** Gaps with some event days but under MOSTLY_EVENT: left out of both sides */
  mixed: number
  /**
   * Per event: the gaps mostly inside it (several for a multi-day event with daily uploads), combined; perDay null
   * when no gap is. `share` = the highest share of any gap's days that are this event's days.
   */
  perEvent: { event: EventData; intervals: Interval[]; perDay: PerMetric<number> | null; share: number }[]
}

const group = (list: Interval[]): RateGroup | null => {
  if (list.length === 0) return null
  const days = list.reduce((n, iv) => n + iv.days, 0)
  const perDay = Object.fromEntries(METRICS.map((m) => [m, list.reduce((n, iv) => n + iv.delta[m], 0) / days])) as PerMetric<number>
  return { perDay, days, intervals: list.length }
}

/**
 * Per-day rates during events vs other days for one trainer's snapshots. Rates are averaged per gap between
 * uploads, so only gaps mostly inside an event count as "during", and gaps with no event days as "other".
 */
export const eventComparison = (snapshots: SnapshotData[], events: EventData[]): EventComparison => {
  const ivs = intervals(snapshots)
  const days = eventDaySet(events)
  const during: Interval[] = []
  const other: Interval[] = []
  let mixed = 0
  for (const iv of ivs) {
    const share = eventShare(iv, days)
    if (share >= MOSTLY_EVENT) during.push(iv)
    else if (share === 0) other.push(iv)
    else mixed++
  }
  const d = group(during)
  const o = group(other)
  const ratio = Object.fromEntries(
    METRICS.map((m) => [m, d && o && o.perDay[m] > 0 ? d.perDay[m] / o.perDay[m] : null]),
  ) as PerMetric<number | null>

  const perEvent = sortEvents(events).map((event) => {
    const own = eventDaySet([event])
    const shares = ivs.map((iv) => ({ iv, share: eventShare(iv, own) }))
    const inside = shares.filter((x) => x.share >= MOSTLY_EVENT).map((x) => x.iv)
    const share = Math.max(0, ...shares.map((x) => x.share))
    return { event, intervals: inside, perDay: group(inside)?.perDay ?? null, share }
  })

  return { during: d, other: o, ratio, mixed, perEvent }
}

/** Names of the events overlapping an interval's days (for the data table) */
export const eventsInInterval = (iv: { from: { capturedOn: string }; to: { capturedOn: string } }, events: EventData[]) => {
  const ivDays = intervalDays(iv)
  if (ivDays.length === 0) return []
  const first = ivDays[0]
  const last = ivDays[ivDays.length - 1]
  return sortEvents(events).filter((e) => e.startDate <= last && e.endDate >= first)
}

