// Pure data shaping for the dashboard: which trainer, tile values, "since last upload" lines, chart series.
import { groupByTrainer, type SnapshotData } from './snapshot'
import { type Metric, type Interval, METRICS, lifetimeRates, intervals, onePerDay, daysBetween } from './stats'
import { type DistanceUnit, fromKm } from './parse'
import type { GoalPace, GoalProgress, GoalTarget } from './goals'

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
  const title = `${info.label}: ${withUnit(goal.target)} by ${fmtDate(goal.targetDate)}`
  const progressText = progress
    ? `${amount(progress.current)} of ${amount(goal.target)} ${info.noun(goal.target)} · ${Math.floor(progress.fraction * 100)}% of the way since ${fmtDate(progress.startDate)}`
    : null

  switch (pace.status) {
    case 'reached': {
      const d = pace.daysEarly
      const when = d > 0 ? `${plural(d, 'day')} early` : d < 0 ? `${plural(-d, 'day')} late` : 'right on the day'
      return { title, status: `Reached ${fmtDate(pace.reachedOn)} · ${when}`, detail: null, progress: progressText }
    }
    case 'missed':
      return {
        title,
        status: `Missed · ${withUnit(pace.shortBy)} short`,
        detail: `The target date was ${fmtDate(goal.targetDate)}.`,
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
      return { title, status, detail: parts.join(' · '), progress: progressText }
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
