// Year in review card (11.2): the words and numbers on the card, from a yearSummary. Pure; the canvas drawing is in
// charts/drawYearCard.ts and only places what this returns.
import { METRICS, type Metric } from './stats'
import { type YearSummary, MIN_MONTH_COVERAGE } from './yearReview'
import type { DistanceUnit } from './parse'
import { metricInfo, fmtFull, fmtRate, fmtDate } from './dashboardData'

export interface YearCardStat {
  metric: Metric
  label: string
  /** Gained in the year, e.g. "+3,650" or "+1,204.5 km" */
  value: string
  /** "10 a day · 1.4× your average" */
  rate: string
  /** "Best month: March"; null when no month was covered enough to say */
  bestMonth: string | null
}

export interface YearCardBar {
  /** First letter of the month, for the axis */
  label: string
  /** Full month name, for the table and screen readers */
  name: string
  /** XP per day that month; null when no gap covers it */
  value: number | null
  /** Less than half the month covered: drawn paler, never the best month */
  partial: boolean
  /** The one value printed on the chart (the best month), else null */
  valueLabel: string | null
}

export interface YearCardView {
  trainerName: string
  /** "2026 in review" or, for a year still going, "2026 so far" */
  title: string
  /** "Jan 1 – Dec 31, 2026 · 365 days · 52 screenshots" */
  range: string
  stats: YearCardStat[]
  /** "Level 45 → 48" */
  levels: string
  /** "Reached 46 on Mar 1 · 48 on Sep 1", "No level-ups", … */
  levelDetail: string
  bars: YearCardBar[]
  /** Table under the card: months any gap covers, per-day rates */
  months: { name: string; covered: string; perDay: Record<Metric, string> }[]
  /** Under the chart: months are spread estimates */
  note: string
  /** Suggested PNG file name */
  fileName: string
}

const monthName = (ym: string, month: 'long' | 'narrow') => fmtDate(`${ym}-01`, { month })

/** "Mar 3 – Dec 30, 2026", or both years when they differ */
export const fmtRange = (from: string, to: string) =>
  from.slice(0, 4) === to.slice(0, 4)
    ? `${fmtDate(from, { month: 'short', day: 'numeric' })} – ${fmtDate(to)}`
    : `${fmtDate(from)} – ${fmtDate(to)}`

/** More level-ups than this are summarised instead of listed */
export const MAX_LISTED_LEVEL_UPS = 4

const plural = (n: number, one: string, many: string) => `${fmtFull(n)} ${n === 1 ? one : many}`

/**
 * Card contents. The summary's distances must already be in `unit` (as the dashboard's are). `today` decides whether
 * the year is still going.
 */
export const yearCardView = (y: YearSummary, unit: DistanceUnit, today: string): YearCardView => {
  const info = metricInfo(unit)
  const inProgress = y.year === Number(today.slice(0, 4)) && y.endOffsetDays < 0

  const stats = METRICS.map((m): YearCardStat => {
    const i = info[m]
    const value = `+${fmtFull(y.gained[m], i.decimals)}${m === 'distanceKm' ? ` ${unit}` : m === 'totalXp' ? ' XP' : ''}`
    const vs = y.vsLifetime[m]
    const rate = `${fmtRate(y.perDay[m])}${m === 'distanceKm' ? ` ${unit}` : m === 'totalXp' ? ' XP' : ''} a day${
      vs === null ? '' : ` · ${fmtFull(vs, 1)}× your average`
    }`
    const best = y.bestMonth[m]
    return { metric: m, label: i.label, value, rate, bestMonth: best ? `Best month: ${monthName(best.month, 'long')}` : null }
  })

  const day = (iso: string) => fmtDate(iso, { month: 'short', day: 'numeric' })
  const lastUp = y.levelUps[y.levelUps.length - 1]
  const levelDetail =
    y.levels.gained <= 0
      ? 'No level-ups this year'
      : y.levelUps.length > MAX_LISTED_LEVEL_UPS
        ? `${plural(y.levels.gained, 'level', 'levels')} gained · first new level on ${day(y.levelUps[0].firstSeenOn)} · level ${lastUp.level} on ${day(lastUp.firstSeenOn)}`
        : `Reached ${y.levelUps.map((u) => `${u.level} on ${day(u.firstSeenOn)}`).join(' · ')}`

  const byMonth = new Map(y.months.map((mo) => [mo.month, mo]))
  const best = y.bestMonth.totalXp
  const bars = Array.from({ length: 12 }, (_, i): YearCardBar => {
    const ym = `${y.year}-${String(i + 1).padStart(2, '0')}`
    const mo = byMonth.get(ym)
    return {
      label: monthName(ym, 'narrow'),
      name: monthName(ym, 'long'),
      value: mo ? Math.max(0, mo.perDay.totalXp) : null,
      partial: mo ? mo.coveredDays < mo.daysInMonth * MIN_MONTH_COVERAGE : false,
      valueLabel: mo && best && mo.month === best.month ? fmtRate(mo.perDay.totalXp) : null,
    }
  })

  return {
    trainerName: y.end.trainerName,
    title: inProgress ? `${y.year} so far` : `${y.year} in review`,
    range: `${fmtRange(y.start.capturedOn, y.end.capturedOn)} · ${plural(y.days, 'day', 'days')} · ${plural(y.readings, 'screenshot', 'screenshots')}`,
    stats,
    levels: y.levels.gained > 0 ? `Level ${y.levels.from} → ${y.levels.to}` : `Level ${y.levels.to}`,
    levelDetail,
    bars,
    months: y.months.map((mo) => ({
      name: monthName(mo.month, 'long'),
      covered: `${mo.coveredDays} of ${mo.daysInMonth} days`,
      perDay: Object.fromEntries(METRICS.map((m) => [m, fmtRate(mo.perDay[m])])) as Record<Metric, string>,
    })),
    note: `Months are estimates: what you gained between two screenshots is spread evenly over the days between them.${
      bars.some((b) => b.partial) ? ' Pale bars: less than half the month covered.' : ''
    }`,
    fileName: `pogo-diary-${y.year}-${y.end.trainerName.replace(/[^\p{L}\p{N}_-]+/gu, '') || 'trainer'}.png`,
  }
}
