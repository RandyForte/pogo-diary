// Pure data shaping for the dashboard: which trainer, tile values, "since last upload" lines, chart series.
import { groupByTrainer, type SnapshotData } from './snapshot'
import { type Metric, type Interval, type PerMetric, type BusyDay, METRICS, lifetimeRates, intervals, onePerDay, daysBetween, addDays } from './stats'
import { type DistanceUnit, fromKm } from './parse'
import type { GoalPace, GoalProgress, GoalTarget } from './goals'
import { RESEARCH_FROM_LEVEL } from './levels'
import { type EventData, type EventComparison, sortEvents } from './events'

export const METRIC_INFO: Record<Metric, { label: string; unit: string; noun: (n: number) => string; decimals: number }> = {
  distanceKm: { label: 'Distance walked', unit: 'km', noun: () => 'km', decimals: 1 },
  pokemonCaught: { label: 'Pokémon caught', unit: '', noun: (n) => (n === 1 ? 'catch' : 'catches'), decimals: 0 },
  pokestopsVisited: { label: 'PokéStops visited', unit: '', noun: (n) => (n === 1 ? 'PokéStop' : 'PokéStops'), decimals: 0 },
  totalXp: { label: 'Total XP', unit: 'XP', noun: () => 'XP', decimals: 0 },
}

/** Labels with the distance unit swapped in */
export const metricInfo = (unit: DistanceUnit): typeof METRIC_INFO => ({
  ...METRIC_INFO,
  distanceKm: { ...METRIC_INFO.distanceKm, unit, noun: () => unit },
})

/**
 * Snapshot with its distance converted to the display unit (the field keeps its name). Everything derived from it,
 * like deltas, rates, ratios and best/worst, scales in proportion, so the dashboard converts once, up front.
 */
export const inDisplayUnit = <S extends SnapshotData>(s: S, unit: DistanceUnit): S =>
  unit === 'km' ? s : { ...s, distanceKm: fromKm(s.distanceKm, unit) }

/** Full number with separators, e.g. 12,592.1 */
export const fmtFull = (n: number, decimals = 0) =>
  n.toLocaleString(undefined, { maximumFractionDigits: decimals, minimumFractionDigits: 0 })

/** Compact for big numbers (139.8M, 288.9K); full below 100,000 */
export const fmtCompact = (n: number, decimals = 0) =>
  Math.abs(n) >= 100_000
    ? n.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })
    : fmtFull(n, decimals)

/** A per-day rate: 1 decimal under 10, whole numbers above, compact when large */
export const fmtRate = (n: number) =>
  Math.abs(n) < 10 ? fmtFull(n, 1) : fmtCompact(Math.round(n))

/** "2026-01-08" → "Jan 8, 2026" (local, no time-zone shift) */
export const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts)
}

/** ISO date → uPlot x value (seconds at local midnight, so axis labels show the same calendar day) */
export const toChartTime = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).getTime() / 1000
}

// ── 5.5 Trainers ────────────────────────────────────────────────────────────

/** Trainer groups, most recently updated first (that one is the default selection) */
export const trainersByRecency = <S extends SnapshotData>(snapshots: S[]) =>
  groupByTrainer(snapshots).sort((a, b) =>
    b.snapshots[b.snapshots.length - 1].capturedOn.localeCompare(a.snapshots[a.snapshots.length - 1].capturedOn),
  )

// ── 5.1 Stat tiles ──────────────────────────────────────────────────────────

export interface Tile {
  metric: Metric
  label: string
  total: number
  /** Display value, compact when large */
  value: string
  perDay: number
  /** "≈ 20.2 per day since Jul 14, 2016" */
  sub: string
}

/** `latest` already in the display unit (see inDisplayUnit) */
export const statTiles = (latest: SnapshotData, distanceUnit: DistanceUnit = 'km'): Tile[] => {
  const { perDay } = lifetimeRates(latest)
  return METRICS.map((metric) => {
    const info = metricInfo(distanceUnit)[metric]
    const unit = info.unit ? ` ${info.unit}` : ''
    return {
      metric,
      label: info.label,
      total: latest[metric],
      value: `${fmtCompact(latest[metric], info.decimals)}${unit}`,
      perDay: perDay[metric],
      sub: `${fmtRate(perDay[metric])}${unit} per day since ${fmtDate(latest.startDate)}`,
    }
  })
}

// ── 5.2 Since last upload ───────────────────────────────────────────────────

export interface SinceLastLine {
  metric: Metric
  /** "+4,012 catches in 7 days" */
  text: string
  /** "3.1× your average", or null if there's no average to compare with */
  comparison: string | null
}

/** The latest interval, phrased per metric; null with fewer than two upload days */
export const sinceLastUpload = (
  snapshots: SnapshotData[],
  unit: DistanceUnit = 'km',
): { interval: Interval; lines: SinceLastLine[] } | null => {
  const ivs = intervals(snapshots)
  const iv = ivs[ivs.length - 1]
  if (!iv) return null
  const days = `${iv.days} ${iv.days === 1 ? 'day' : 'days'}`
  return {
    interval: iv,
    lines: METRICS.map((metric) => {
      const info = metricInfo(unit)[metric]
      const d = iv.delta[metric]
      const sign = d > 0 ? '+' : d < 0 ? '−' : '±'
      const amount = fmtCompact(Math.abs(d), info.decimals)
      const ratio = iv.vsLifetime[metric]
      return {
        metric,
        text: `${sign}${amount} ${info.noun(Math.abs(d))} in ${days}`,
        comparison: ratio === null ? null : `${ratio.toFixed(ratio < 10 ? 1 : 0)}× your average`,
      }
    }),
  }
}

// ── 5.3 / 5.4 Chart series ──────────────────────────────────────────────────

/** Cumulative totals over time: one point per upload day */
export const cumulativeSeries = (snapshots: SnapshotData[], metric: Metric) => {
  const list = onePerDay(snapshots)
  return { x: list.map((s) => toChartTime(s.capturedOn)), y: list.map((s) => s[metric]), dates: list.map((s) => s.capturedOn) }
}

/**
 * Per-day rate for each interval as a step line: each interval's rate is held from its start to its end.
 * Points are at interval starts, plus the last interval's end repeating its rate so the final step has width.
 */
export const rateSeries = (ivs: Interval[], metric: Metric) => {
  if (ivs.length === 0) return { x: [], y: [] }
  const x = [...ivs.map((iv) => toChartTime(iv.from.capturedOn)), toChartTime(ivs[ivs.length - 1].to.capturedOn)]
  const y = [...ivs.map((iv) => iv.perDay[metric]), ivs[ivs.length - 1].perDay[metric]]
  return { x, y }
}

// ── 8.3 Goal cards ──────────────────────────────────────────────────────────

export interface GoalCardText {
  /** "Pokémon caught: 11,000 by Jun 30, 2026" */
  title: string
  /** "On track · 6 days ahead", "Behind · 27 days late at this pace", "Reached Jan 11, 2026 · 20 days early" */
  status: string
  /** "Need 23.3/day · doing 30/day · at this pace: Feb 4, 2026" (active goals) or the missed date */
  detail: string | null
  /** "10,300 of 11,000 catches · 43% of the way since Jan 1, 2026" */
  progress: string | null
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Wording for one goal card. `goal`, `pace` and `progress` all in the display unit (see goalInDisplayUnit). */
export const goalCardText = (
  goal: GoalTarget,
  pace: GoalPace,
  progress: GoalProgress | null,
  unit: DistanceUnit = 'km',
): GoalCardText => {
  const info = metricInfo(unit)[goal.metric]
  const amount = (n: number) => fmtFull(n, info.decimals)
  const withUnit = (n: number) => `${amount(n)}${info.unit ? ` ${info.unit}` : ''}`
  const title = goal.level
    ? `Level ${goal.level} by ${fmtDate(goal.targetDate)}`
    : `${info.label}: ${withUnit(goal.target)} by ${fmtDate(goal.targetDate)}`
  const progressText = progress
    ? `${amount(progress.current)} of ${amount(goal.target)} ${info.noun(goal.target)} · ${Math.floor(progress.fraction * 100)}% of the way since ${fmtDate(progress.startDate)}`
    : null
  const research =
    goal.level && goal.level >= RESEARCH_FROM_LEVEL ? `Levels ${RESEARCH_FROM_LEVEL}–80 also need their Level-Up Research.` : null
  const withResearch = (detail: string | null) => (research && pace.status !== 'reached' ? [detail, research].filter(Boolean).join(' ') : detail)

  switch (pace.status) {
    case 'reached': {
      const d = pace.daysEarly
      const when = d > 0 ? `${plural(d, 'day')} early` : d < 0 ? `${plural(-d, 'day')} late` : 'right on the day'
      return { title, status: `Reached ${fmtDate(pace.reachedOn)} · ${when}`, detail: null, progress: progressText }
    }
    case 'xp-reached':
      return {
        title,
        status: 'XP reached',
        detail:
          goal.level && goal.level >= RESEARCH_FROM_LEVEL
            ? `Finish level ${goal.level}'s Level-Up Research to reach it.`
            : `Level ${goal.level} should show on your next screenshot.`,
        progress: progressText,
      }
    case 'missed':
      return {
        title,
        status: `Missed · ${withUnit(pace.shortBy)} short`,
        detail: withResearch(`The target date was ${fmtDate(goal.targetDate)}.`),
        progress: progressText,
      }
    case 'active': {
      const rate = (n: number) => `${fmtRate(n)}${info.unit ? ` ${info.unit}` : ''}/day`
      const doing = `doing ${rate(pace.pacePerDay)}${pace.basis === 'lifetime' ? ' (lifetime average)' : ''}`
      const parts = [`Need ${rate(pace.neededPerDay)}`, doing]
      if (pace.projectedDate) parts.push(`at this pace: ${fmtDate(pace.projectedDate)}`)
      const status =
        pace.daysAhead === null
          ? `No progress since the previous upload, so no estimate`
          : pace.daysAhead > 0
            ? `On track · ${plural(pace.daysAhead, 'day')} ahead`
            : pace.daysAhead === 0
              ? 'On track · right on schedule'
              : `Behind · ${plural(-pace.daysAhead, 'day')} late at this pace`
      return { title, status, detail: withResearch(parts.join(' · ')), progress: progressText }
    }
  }
}

// ── 9.3 Upload nudge ────────────────────────────────────────────────────────

/** Nudge once the latest upload is this many days old (weekly uploads keep the charts meaningful) */
export const NUDGE_AFTER_DAYS = 7

/** "Last upload 9 days ago…" when the trainer's latest snapshot is a week old or more; otherwise null */
export const uploadNudge = (lastCapturedOn: string, today: string): string | null => {
  const days = daysBetween(lastCapturedOn, today)
  if (days < NUDGE_AFTER_DAYS) return null
  return `Last upload ${days} days ago. Add a screenshot for finer charts and up-to-date goals.`
}

// ── 10.2 Events on the charts ───────────────────────────────────────────────

export interface EventSpan {
  name: string
  /** Chart x values (seconds): from the start day's midnight to the midnight after the last day */
  x0: number
  x1: number
}

/** Events overlapping the chart's x range [xMin, xMax], oldest first, as x spans */
export const eventSpans = (events: EventData[], xMin: number, xMax: number): EventSpan[] =>
  sortEvents(events)
    .map((e) => ({ name: e.name, x0: toChartTime(e.startDate), x1: toChartTime(addDays(e.endDate, 1)) }))
    .filter((s) => s.x1 > xMin && s.x0 < xMax)

// ── 10.3 Events vs other days, phrased ─────────────────────────────────────

/** "Jan 18, 2026" or "Jul 11, 2026 – Jul 12, 2026" */
export const fmtEventDates = (e: EventData) =>
  e.startDate === e.endDate ? fmtDate(e.startDate) : `${fmtDate(e.startDate)} – ${fmtDate(e.endDate)}`

const fmtRatio = (r: number | null) => (r === null ? '—' : `${r.toFixed(r < 10 ? 1 : 0)}×`)

export interface ComparisonView {
  /** One row per metric: per-day during events, on other days, and the ratio */
  rows: { metric: Metric; label: string; during: string; other: string; ratio: string }[]
  /** "1 gap during events (1 day) · 3 gaps on other days (20 days)", plus any left out */
  basis: string
  perEvent: { name: string; dates: string; gap: string | null; ratios: PerMetric<string> }[]
  /** Upload advice when some event has no gap mostly inside it */
  tip: string | null
}

const gaps = (n: number) => `${n} ${n === 1 ? 'gap' : 'gaps'}`
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** Wording for the events comparison; `c` computed from snapshots already in the display unit */
export const comparisonView = (c: EventComparison, unit: DistanceUnit = 'km'): ComparisonView => {
  const info = metricInfo(unit)
  const rate = (m: Metric, n: number | undefined) => (n === undefined ? '—' : `${fmtRate(n)}${info[m].unit ? ` ${info[m].unit}` : ''}/day`)
  const rows = METRICS.map((m) => ({
    metric: m,
    label: info[m].label,
    during: rate(m, c.during?.perDay[m]),
    other: rate(m, c.other?.perDay[m]),
    ratio: fmtRatio(c.ratio[m]),
  }))
  const parts = [
    c.during ? `${gaps(c.during.intervals)} during events (${days(c.during.days)})` : 'no gaps mostly inside an event yet',
    c.other ? `${gaps(c.other.intervals)} on other days (${days(c.other.days)})` : 'no gaps without events yet',
  ]
  if (c.mixed) parts.push(`${gaps(c.mixed)} partly in an event left out`)
  const shortDate = (iso: string) => fmtDate(iso, { month: 'short', day: 'numeric' })
  const perEvent = c.perEvent.map(({ event, intervals: ivs, perDay }) => ({
    name: event.name,
    dates: fmtEventDates(event),
    gap: ivs.length ? `${shortDate(ivs[0].from.capturedOn)} → ${shortDate(ivs[ivs.length - 1].to.capturedOn)}` : null,
    ratios: Object.fromEntries(
      METRICS.map((m) => {
        const other = c.other?.perDay[m]
        return [m, perDay && other ? fmtRatio(perDay[m] / other) : '—']
      }),
    ) as PerMetric<string>,
  }))
  const tip = c.perEvent.some((p) => !p.perDay)
    ? 'To measure an event, add a screenshot on the morning it starts and another on the morning after it ends, so one gap between uploads covers just the event.'
    : null
  return { rows, basis: parts.join(' · '), perEvent, tip }
}

// ── 10c.3 Busy days, phrased ───────────────────────────────────────────────

export interface BusyDayView {
  date: string
  /** "Sat, Jan 10, 2026 · 08:00 → 20:00 (12 h) · 3 uploads" */
  heading: string
  /** "+360 catches · 30/hour" per metric */
  lines: { metric: Metric; text: string }[]
}

/** 12 → "12 h", 13.5 → "13 h 30 min", 0.25 → "15 min" */
export const fmtHours = (h: number) => {
  const total = Math.round(h * 60)
  const hh = Math.floor(total / 60)
  const mm = total % 60
  return [hh ? `${hh} h` : '', mm ? `${mm} min` : ''].filter(Boolean).join(' ') || '0 min'
}

/** `day` from snapshots already in the display unit */
export const busyDayView = (day: BusyDay, unit: DistanceUnit = 'km'): BusyDayView => {
  const info = metricInfo(unit)
  const span =
    day.first.capturedTime && day.last.capturedTime
      ? ` · ${day.first.capturedTime} → ${day.last.capturedTime}${day.hours ? ` (${fmtHours(day.hours)})` : ''}`
      : ''
  return {
    date: day.date,
    heading: `${fmtDate(day.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}${span} · ${day.uploads} uploads`,
    lines: METRICS.map((m) => {
      const d = day.delta[m]
      const sign = d > 0 ? '+' : d < 0 ? '−' : '±'
      const perHour = day.perHour ? ` · ${fmtRate(day.perHour[m])}${info[m].unit ? ` ${info[m].unit}` : ''}/hour` : ''
      return { metric: m, text: `${sign}${fmtCompact(Math.abs(d), info[m].decimals)} ${info[m].noun(Math.abs(d))}${perHour}` }
    }),
  }
}
