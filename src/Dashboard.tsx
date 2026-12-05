import { useMemo, useState } from 'react'
import { type SnapshotData, trainerKey, todayIso } from './snapshot'
import { type Goal, type GoalData, goalsForTrainer } from './goals'
import { GoalsSection } from './GoalsSection'
import { METRICS, intervals, onePerDay, levelEta, type LevelEta } from './stats'
import { uploadNudge, trainersByRecency, statTiles, sinceLastUpload, METRIC_INFO, inDisplayUnit, fmtDate, fmtFull, fmtCompact } from './dashboardData'
import { useSettings } from './settings'
import { MetricCard } from './charts/MetricCard'
import { CHART } from './charts/theme'

const etaText = (eta: LevelEta | null): string | null => {
  if (!eta) return null
  switch (eta.status) {
    case 'no-target':
      return null
    case 'xp-done':
      return `You have the XP for level ${eta.level}: only the level-up tasks are left.`
    case 'no-pace':
      return `${fmtFull(eta.remainingXp)} XP to level ${eta.level}. No XP gained since the previous upload, so no estimate.`
    case 'eta':
      return `${fmtFull(eta.remainingXp)} XP to level ${eta.level}: about ${eta.days} ${eta.days === 1 ? 'day' : 'days'} (${fmtDate(eta.date)}) at your ${eta.basis === 'recent' ? 'recent' : 'lifetime'} pace of ${fmtCompact(Math.round(eta.xpPerDay))} XP/day.`
  }
}

interface Props {
  snapshots: SnapshotData[]
  /** All trainers' goals; the goals section shows when the save/delete handlers are given */
  goals?: Goal[]
  /** Save a new goal (id null) or changes to one */
  onSaveGoal?: (data: GoalData, id: string | null) => Promise<void>
  onDeleteGoal?: (id: string) => Promise<void>
}

/** Stats, goals and charts for one trainer at a time */
export function Dashboard({ snapshots, goals = [], onSaveGoal, onDeleteGoal }: Props) {
  const unit = useSettings().settings.distanceUnit
  const trainers = useMemo(() => trainersByRecency(snapshots), [snapshots])
  const [selected, setSelected] = useState<string | null>(null)
  const group = trainers.find((t) => trainerKey(t.trainerName) === selected) ?? trainers[0]

  // Distances converted to the display unit once; everything below is unit-agnostic
  const list = useMemo(() => (group ? onePerDay(group.snapshots).map((s) => inDisplayUnit(s, unit)) : []), [group, unit])
  const ivs = useMemo(() => intervals(list), [list])
  if (!group) return null

  const latest = list[list.length - 1]
  const tiles = statTiles(latest, unit)
  const since = sinceLastUpload(list, unit)
  const eta = etaText(levelEta(list))
  const nudge = uploadNudge(latest.capturedOn, todayIso())

  return (
    <section aria-label="Dashboard" style={{ maxWidth: 960, margin: '0 auto' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12, justifyContent: 'space-between' }}>
        <h2 style={{ margin: '0 0 4px' }}>
          {group.trainerName} <span style={{ fontWeight: 'normal', color: CHART.textSecondary }}>· level {latest.level}</span>
        </h2>
        {trainers.length > 1 && (
          <label style={{ fontSize: '0.9em' }}>
            Trainer{' '}
            <select value={trainerKey(group.trainerName)} onChange={(e) => setSelected(e.target.value)}>
              {trainers.map((t) => (
                <option key={trainerKey(t.trainerName)} value={trainerKey(t.trainerName)}>
                  {t.trainerName}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p style={{ margin: '0 0 12px', color: CHART.textSecondary, textAlign: 'left' }}>
        As of {fmtDate(latest.capturedOn)} · {list.length} {list.length === 1 ? 'upload' : 'uploads'} · playing since{' '}
        {fmtDate(latest.startDate)}
      </p>
      {nudge && (
        <p className="banner banner-info" role="note" aria-label="Upload reminder" style={{ maxWidth: 'none', margin: '0 0 12px', textAlign: 'left' }}>
          {nudge}
        </p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 12 }}>
        {tiles.map((t) => (
          <div key={t.metric} className="card" style={{ textAlign: 'left' }} aria-label={t.label} role="group">
            <div style={{ color: CHART.textSecondary, fontSize: '0.9em' }}>{t.label}</div>
            <div style={{ fontSize: '1.8em', fontWeight: 600 }} title={fmtFull(t.total, METRIC_INFO[t.metric].decimals)}>
              {t.value}
            </div>
            <div style={{ color: CHART.textSecondary, fontSize: '0.85em' }}>{t.sub}</div>
          </div>
        ))}
      </div>

      {eta && (
        <p style={{ textAlign: 'left', margin: '12px 0 0' }} aria-label="Next level">
          {eta}
        </p>
      )}

      {since && (
        <div className="card" style={{ textAlign: 'left', marginTop: 12 }} role="group" aria-label="Since last upload">
          <div style={{ color: CHART.textSecondary, fontSize: '0.9em', marginBottom: 4 }}>
            Since last upload ({fmtDate(since.interval.from.capturedOn)} → {fmtDate(since.interval.to.capturedOn)})
          </div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {since.lines.map((l) => (
              <li key={l.metric}>
                <strong>{l.text}</strong>
                {l.comparison && <span style={{ color: CHART.textSecondary }}> · {l.comparison}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {onSaveGoal && onDeleteGoal && (
        <GoalsSection
          snapshots={list}
          goals={goalsForTrainer(goals, group.trainerName)}
          unit={unit}
          onSave={(target, id) => onSaveGoal({ ...target, trainerName: group.trainerName, createdOn: todayIso() }, id)}
          onDelete={onDeleteGoal}
        />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 12, marginTop: 12 }}>
        {METRICS.map((m) => (
          <MetricCard key={m} metric={m} snapshots={list} ivs={ivs} unit={unit} />
        ))}
      </div>

      <p style={{ color: CHART.textSecondary, fontSize: '0.85em', textAlign: 'left' }}>
        Rates are averaged over each gap between uploads: the game only shows totals, so a week between screenshots
        becomes one average for that week. Upload more often for finer detail. “Your average” is your lifetime
        per-day average up to the start of that gap.
      </p>
    </section>
  )
}
