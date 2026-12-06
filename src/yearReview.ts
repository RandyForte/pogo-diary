// Year in review (Phase 11): what one trainer gained in a calendar year. Pure; dates are ISO YYYY-MM-DD strings.
//
// Readings are irregular, so the year is measured between the two readings nearest its edges, and the card says
// which dates were used. As elsewhere, a reading on day D covers from D, so a reading on Jan 1 of the next year
// closes the year exactly (same rule as the event comparison: a gap runs up to the day before the next upload).
import type { SnapshotData } from './snapshot'
import { METRICS, type Metric, type PerMetric, addDays, daysBetween, lifetimeRates, onePerDay, intervals } from './stats'

/** How far outside the year a reading may be and still stand in for its start or end */
export const YEAR_EDGE_SLACK_DAYS = 31
/** A month only competes for "best month" when gaps cover at least this share of its days */
export const MIN_MONTH_COVERAGE = 0.5

const perMetric = <T,>(f: (m: Metric) => T): PerMetric<T> =>
  Object.fromEntries(METRICS.map((m) => [m, f(m)])) as PerMetric<T>

export interface MonthGain {
  /** YYYY-MM */
  month: string
  /** Days of the month covered by gaps between readings */
  coveredDays: number
  daysInMonth: number
  /** Gains spread evenly over each gap's days, summed over the covered days */
  gained: PerMetric<number>
  perDay: PerMetric<number>
  /** Longest gap that fed this month: gains from a 40-day gap are an even spread, not what happened that month */
  longestGapDays: number
}

export interface YearSummary<S extends SnapshotData = SnapshotData> {
  year: number
  /** Reading used for the start of the year (nearest Jan 1; may be in late December) */
  start: S
  /** Reading used for the end of the year (nearest Jan 1 of the next year; for the current year, the latest) */
  end: S
  /** Days between the two readings */
  days: number
  /** Days of the year itself between the two readings (365/366 = the whole year) */
  daysInYear: number
  /** start − Jan 1, in days: 0 = exact, positive = the first days of the year are missing, negative = starts early */
  startOffsetDays: number
  /** end − Jan 1 of next year, in days: 0 = exact, negative = the last days of the year are missing */
  endOffsetDays: number
  /** Readings used (one per day) from start to end, inclusive */
  readings: number
  gained: PerMetric<number>
  perDay: PerMetric<number>
  /** perDay ÷ the lifetime average as of the start reading; null when that average is 0 */
  vsLifetime: PerMetric<number | null>
  levels: { from: number; to: number; gained: number }
  /** First reading at each new level, oldest first */
  levelUps: { level: number; firstSeenOn: string }[]
  /** Every month of the year that any gap covers, January first */
  months: MonthGain[]
  /** Month with the highest per-day rate per metric, among months at least half covered; null if none */
  bestMonth: PerMetric<MonthGain | null>
}

const nearest = <S extends SnapshotData>(list: S[], target: string, preferAfter: boolean): S | undefined => {
  let best: S | undefined
  let bestDist = Infinity
  for (const s of list) {
    const d = daysBetween(target, s.capturedOn)
    const dist = Math.abs(d)
    // Ties (one day before vs one day after) go to the reading inside the year, so no other year's play counts
    if (dist < bestDist || (dist === bestDist && (preferAfter ? d > 0 : d < 0))) {
      best = s
      bestDist = dist
    }
  }
  return best
}

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()
const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`

/**
 * Totals gained by one trainer in `year`, from the readings nearest Jan 1 of that year and Jan 1 of the next
 * (each within YEAR_EDGE_SLACK_DAYS outside the year). null when there aren't two different days to measure
 * between. How much of the year that covers is in the offsets; deciding what's "enough" is up to the caller.
 */
export const yearSummary = <S extends SnapshotData>(snapshots: S[], year: number): YearSummary<S> | null => {
  const yearStart = `${year}-01-01`
  const nextYearStart = `${year + 1}-01-01`
  const list = onePerDay(snapshots).filter(
    (s) => s.capturedOn >= addDays(yearStart, -YEAR_EDGE_SLACK_DAYS) && s.capturedOn <= addDays(nextYearStart, YEAR_EDGE_SLACK_DAYS),
  )
  const start = nearest(
    list.filter((s) => s.capturedOn < nextYearStart),
    yearStart,
    true,
  )
  const end = nearest(
    list.filter((s) => s.capturedOn > yearStart),
    nextYearStart,
    false,
  )
  if (!start || !end || end.capturedOn <= start.capturedOn) return null

  const used = list.filter((s) => s.capturedOn >= start.capturedOn && s.capturedOn <= end.capturedOn)
  const days = daysBetween(start.capturedOn, end.capturedOn)
  const gained = perMetric((m) => end[m] - start[m])
  const perDay = perMetric((m) => gained[m] / days)
  const lifetime = lifetimeRates(start).perDay

  const levelUps: YearSummary['levelUps'] = []
  for (let i = 1; i < used.length; i++)
    if (used[i].level > used[i - 1].level) levelUps.push({ level: used[i].level, firstSeenOn: used[i].capturedOn })

  // Months: each gap's gain spread evenly over its days [from, to), counted only inside the year
  const months: MonthGain[] = []
  for (let month = 1; month <= 12; month++) {
    const first = `${monthKey(year, month)}-01`
    const dim = daysInMonth(year, month)
    const afterLast = addDays(first, dim)
    let coveredDays = 0
    let longestGapDays = 0
    const sum = perMetric(() => 0)
    for (const iv of intervals(used)) {
      const from = iv.from.capturedOn > first ? iv.from.capturedOn : first
      const to = iv.to.capturedOn < afterLast ? iv.to.capturedOn : afterLast
      const overlap = daysBetween(from, to)
      if (overlap <= 0) continue
      coveredDays += overlap
      longestGapDays = Math.max(longestGapDays, iv.days)
      for (const m of METRICS) sum[m] += iv.perDay[m] * overlap
    }
    if (coveredDays === 0) continue
    months.push({
      month: monthKey(year, month),
      coveredDays,
      daysInMonth: dim,
      gained: sum,
      perDay: perMetric((m) => sum[m] / coveredDays),
      longestGapDays,
    })
  }

  const eligible = months.filter((mo) => mo.coveredDays >= mo.daysInMonth * MIN_MONTH_COVERAGE)
  const bestMonth = perMetric((m) =>
    eligible.reduce<MonthGain | null>((best, mo) => (best === null || mo.perDay[m] > best.perDay[m] ? mo : best), null),
  )

  return {
    year,
    start,
    end,
    days,
    daysInYear: daysBetween(start.capturedOn > yearStart ? start.capturedOn : yearStart, end.capturedOn < nextYearStart ? end.capturedOn : nextYearStart),
    startOffsetDays: daysBetween(yearStart, start.capturedOn),
    endOffsetDays: daysBetween(nextYearStart, end.capturedOn),
    readings: used.length,
    gained,
    perDay,
    vsLifetime: perMetric((m) => (lifetime[m] > 0 ? perDay[m] / lifetime[m] : null)),
    levels: { from: start.level, to: end.level, gained: end.level - start.level },
    levelUps,
    months,
    bestMonth,
  }
}

/** A year is offered for review when its readings cover at least this many of its days */
export const MIN_YEAR_DAYS = 30

/** Years with enough readings for a review (at least MIN_YEAR_DAYS of the year covered), newest first */
export const reviewYears = (snapshots: SnapshotData[]): number[] => {
  const years = new Set(snapshots.map((s) => Number(s.capturedOn.slice(0, 4))))
  return [...years]
    .flatMap((y) => [y - 1, y]) // a reading in early January can close the year before
    .filter((y, i, all) => all.indexOf(y) === i)
    .filter((y) => (yearSummary(snapshots, y)?.daysInYear ?? 0) >= MIN_YEAR_DAYS)
    .sort((a, b) => b - a)
}
