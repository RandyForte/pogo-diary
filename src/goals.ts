// Goals: "reach <target> <metric> by <date>". Pure; dates are ISO YYYY-MM-DD strings. Storage and UI live elsewhere.
import type { SnapshotData } from './snapshot'
import { type Metric, addDays, daysBetween, intervals, lifetimeRates, onePerDay } from './stats'

export interface GoalTarget {
  metric: Metric
  /** Total to reach (distance in km, like everything stored) */
  target: number
  /** ISO date to reach it by (inclusive) */
  targetDate: string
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

  const first = list.find((s) => s[metric] >= target)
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
