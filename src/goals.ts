// Goals: "reach <target> <metric> by <date>". Pure; dates are ISO YYYY-MM-DD strings. Storage and UI live elsewhere.
import { type SnapshotData, trainerKey } from './snapshot'
import { type Metric, METRICS, addDays, daysBetween, intervals, isIsoDate, lifetimeRates, onePerDay } from './stats'
import { type DistanceUnit, fromKm, parseDistance, parseNumber } from './parse'
import { TOP_LEVEL, totalXpForLevel } from './levels'

export interface GoalTarget {
  metric: Metric
  /** Total to reach (distance in km, like everything stored) */
  target: number
  /** ISO date to reach it by (inclusive) */
  targetDate: string
  /** Level goals: the level aimed for (metric is totalXp, target its total XP from levels.ts) */
  level?: number
}

export type GoalPace =
  | {
      status: 'reached'
      current: number
      target: number
      /** Capture date of the first snapshot at or above the target */
      reachedOn: string
      /** Days before the target date it was reached (negative = reached late) */
      daysEarly: number
    }
  | {
      /** Level goals: the total XP is there but no screenshot shows the level yet (research tasks, or an older
       *  screenshot levelled on the pre-October-2025 curve) */
      status: 'xp-reached'
      current: number
      target: number
    }
  | {
      status: 'missed' // target date is before today and the latest snapshot is still short
      current: number
      target: number
      shortBy: number
    }
  | {
      status: 'active'
      current: number
      target: number
      remaining: number
      /** Capture date of the latest snapshot: the pace figures are as of this day */
      asOf: string
      /** Days from asOf to the target date (at least 1) */
      daysLeft: number
      neededPerDay: number
      /** Per day over the most recent gap between uploads; null with a single snapshot */
      recentPerDay: number | null
      lifetimePerDay: number
      /** Pace used for the projection: recent if there is one, else lifetime (same rule as levelEta) */
      pacePerDay: number
      basis: 'recent' | 'lifetime'
      /** Date the target is reached at that pace; null if not gaining anything */
      projectedDate: string | null
      /** Target date minus projected date: positive = ahead, negative = behind; null with no pace */
      daysAhead: number | null
      onTrack: boolean
    }

/**
 * Where a goal stands for one trainer's snapshots: reached, missed, or the pace needed vs the current pace.
 * `today` (ISO) only decides whether the target date has passed. Returns null with no snapshots.
 */
export const goalPace = (snapshots: SnapshotData[], goal: GoalTarget, today: string): GoalPace | null => {
  const list = onePerDay(snapshots)
  const latest = list[list.length - 1]
  if (!latest) return null
  const { metric, target, targetDate } = goal
  const current = latest[metric]

  // Level goals are reached when a screenshot shows the level (XP alone isn't enough from level 71)
  const first = goal.level ? list.find((s) => s.level >= goal.level!) : list.find((s) => s[metric] >= target)
  if (goal.level && !first && current >= target) return { status: 'xp-reached', current, target }
  if (first) {
    return { status: 'reached', current, target, reachedOn: first.capturedOn, daysEarly: daysBetween(first.capturedOn, targetDate) }
  }
  if (targetDate < today) return { status: 'missed', current, target, shortBy: target - current }

  const remaining = target - current
  const asOf = latest.capturedOn
  const daysLeft = Math.max(1, daysBetween(asOf, targetDate))
  const neededPerDay = remaining / daysLeft

  const ivs = intervals(list)
  const recent = ivs[ivs.length - 1]
  const recentPerDay = recent ? recent.perDay[metric] : null
  const lifetimePerDay = lifetimeRates(latest).perDay[metric]
  const basis = recentPerDay === null ? 'lifetime' : 'recent'
  const pacePerDay = recentPerDay ?? lifetimePerDay

  const projectedDate = pacePerDay > 0 ? addDays(asOf, Math.ceil(remaining / pacePerDay)) : null
  const daysAhead = projectedDate ? daysBetween(projectedDate, targetDate) : null

  return {
    status: 'active',
    current,
    target,
    remaining,
    asOf,
    daysLeft,
    neededPerDay,
    recentPerDay,
    lifetimePerDay,
    pacePerDay,
    basis,
    projectedDate,
    daysAhead,
    onTrack: daysAhead !== null && daysAhead >= 0,
  }
}

// ── 8.2 Saved goals ─────────────────────────────────────────────────────────

/** What the user enters for a goal, plus whose it is and when it was set */
export interface GoalData extends GoalTarget {
  trainerName: string
  /** ISO date the goal was set: progress is measured from the reading on or before this day */
  createdOn: string
}

export interface Goal extends GoalData {
  id: string
  /** ISO timestamp the goal was first saved */
  createdAt: string
}

/** A trainer's goals (trainer names match case-insensitively), soonest target date first */
export const goalsForTrainer = <G extends GoalData>(goals: G[], trainerName: string): G[] =>
  goals
    .filter((g) => trainerKey(g.trainerName) === trainerKey(trainerName))
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.metric.localeCompare(b.metric))

/** Goal with a distance target converted to the display unit, to pair with snapshots from inDisplayUnit */
export const goalInDisplayUnit = <G extends GoalTarget>(g: G, unit: DistanceUnit): G =>
  g.metric === 'distanceKm' && unit !== 'km' ? { ...g, target: fromKm(g.target, unit) } : g

export interface GoalFormValues {
  /** A stat, or 'level' for a level goal (stored as a total-XP goal) */
  metric: Metric | 'level'
  target: string
  targetDate: string
}
export type GoalFormErrors = Partial<Record<keyof GoalFormValues, string>>

/** Form values for editing a goal (distance shown in the display unit, rounded to 0.1) */
export const goalFormFromGoal = (g: GoalTarget, unit: DistanceUnit = 'km'): GoalFormValues =>
  g.level
    ? { metric: 'level', target: String(g.level), targetDate: g.targetDate }
    : {
        metric: g.metric,
        target: g.metric === 'distanceKm' ? String(Math.round(fromKm(g.target, unit) * 10) / 10) : String(g.target),
        targetDate: g.targetDate,
      }

/** Validate the goal form. The target may have thousands separators; a distance is read in `unit` and stored in km. */
export const goalFromForm = (
  v: GoalFormValues,
  unit: DistanceUnit = 'km',
): { data: GoalTarget; errors: null } | { data: null; errors: GoalFormErrors } => {
  const errors: GoalFormErrors = {}
  const isLevel = v.metric === 'level'
  if (!isLevel && !METRICS.includes(v.metric as Metric)) errors.metric = 'Pick a stat'
  const t = v.target.trim()
  const parsed = !t ? null : v.metric === 'distanceKm' ? parseDistance(t, unit) : parseNumber(t)
  if (!t) errors.target = 'Required'
  else if (parsed === null) errors.target = v.metric === 'distanceKm' ? 'Not a distance' : 'Not a whole number'
  else if (isLevel && (parsed < 2 || parsed > TOP_LEVEL)) errors.target = `Must be 2–${TOP_LEVEL}`
  else if (parsed <= 0) errors.target = 'Must be more than 0'
  const targetDate = v.targetDate.trim()
  if (!targetDate) errors.targetDate = 'Required'
  else if (!isIsoDate(targetDate)) errors.targetDate = 'Not a valid date'
  if (Object.keys(errors).length > 0) return { data: null, errors }
  if (isLevel) return { data: { metric: 'totalXp', target: totalXpForLevel(parsed!)!, targetDate, level: parsed! }, errors: null }
  return { data: { metric: v.metric as Metric, target: parsed!, targetDate }, errors: null }
}

// ── 8.3 Progress since the goal was set ────────────────────────────────────

export interface GoalProgress {
  /** Value when the goal was set: the latest reading on or before createdOn (the first reading if none) */
  start: number
  startDate: string
  current: number
  /** Share of the way from start to target, 0–1 */
  fraction: number
}

/**
 * How far along a goal is, measured from when it was set rather than from zero (lifetime totals would make every
 * goal look nearly done). Returns null with no snapshots.
 */
export const goalProgress = (snapshots: SnapshotData[], goal: GoalData): GoalProgress | null => {
  const list = onePerDay(snapshots)
  const latest = list[list.length - 1]
  if (!latest) return null
  const startSnap = list.filter((s) => s.capturedOn <= goal.createdOn).pop() ?? list[0]
  const start = startSnap[goal.metric]
  const current = latest[goal.metric]
  const span = goal.target - start
  const fraction = current >= goal.target ? 1 : span <= 0 ? 1 : Math.min(1, Math.max(0, (current - start) / span))
  return { start, startDate: startSnap.capturedOn, current, fraction }
}
