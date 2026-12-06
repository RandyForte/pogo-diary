import { useId, useMemo, useState } from 'react'
import type { SnapshotData } from './snapshot'
import { todayIso } from './snapshot'
import { METRICS } from './stats'
import {
  type Goal,
  type GoalFormValues,
  type GoalTarget,
  goalFromForm,
  goalFormFromGoal,
  goalInDisplayUnit,
  goalPace,
  goalProgress,
} from './goals'
import { goalCardText, metricInfo, fmtFull } from './dashboardData'
import type { DistanceUnit } from './parse'
import { RESEARCH_FROM_LEVEL, totalXpForLevel } from './levels'
import { CHART } from './charts/theme'

/** Meter colours: same blue ramp, fill = series blue (450), track = blue 100 (dataviz reference palette) */
const METER_FILL = CHART.series
const METER_TRACK = '#cce3fd'

interface Props {
  /** The selected trainer's snapshots, already in the display unit */
  snapshots: SnapshotData[]
  /** That trainer's goals (targets stored in km) */
  goals: Goal[]
  unit: DistanceUnit
  /** Save a new goal (id null) or changes to one */
  onSave: (target: GoalTarget, id: string | null) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

/** Goal cards for one trainer, plus add / edit / delete */
export function GoalsSection({ snapshots, goals, unit, onSave, onDelete }: Props) {
  /** 'new' = adding, a goal id = editing it, null = no form open */
  const [editing, setEditing] = useState<string | null>(null)
  const today = todayIso()
  const latest = snapshots[snapshots.length - 1]
  const editingGoal = goals.find((g) => g.id === editing)

  const save = async (target: GoalTarget) => {
    await onSave(target, editing === 'new' ? null : editing)
    setEditing(null)
  }

  const form = (initial: GoalFormValues) => (
    <GoalForm
      key={`${editing}-${unit}`}
      initial={initial}
      latest={latest}
      unit={unit}
      submitLabel={editing === 'new' ? 'Add goal' : 'Save goal'}
      onSubmit={save}
      onCancel={() => setEditing(null)}
    />
  )

  return (
    <section aria-label="Goals" style={{ marginTop: 16, textAlign: 'left' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h3 style={{ margin: 0 }}>Goals</h3>
        {editing === null && (
          <button type="button" onClick={() => setEditing('new')}>
            Add goal
          </button>
        )}
      </div>

      {editing === 'new' && <div className="card" style={{ marginTop: 8 }}>{form({ metric: 'pokemonCaught', target: '', targetDate: '' })}</div>}

      {goals.length === 0 && editing !== 'new' && (
        <p style={{ color: CHART.textSecondary, margin: '6px 0 0' }}>
          No goals yet. Set one, like 100,000 Pokémon caught by the end of the year, to see the pace you need.
        </p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 12, marginTop: 8 }}>
        {goals.map((g) =>
          editing === g.id && editingGoal ? (
            <div key={g.id} className="card">
              {form(goalFormFromGoal(editingGoal, unit))}
            </div>
          ) : (
            <GoalCard
              key={g.id}
              goal={g}
              snapshots={snapshots}
              unit={unit}
              today={today}
              onEdit={() => setEditing(g.id)}
              onDelete={() => {
                if (window.confirm('Delete this goal?')) void onDelete(g.id)
              }}
            />
          ),
        )}
      </div>
    </section>
  )
}

function GoalCard(props: {
  goal: Goal
  snapshots: SnapshotData[]
  unit: DistanceUnit
  today: string
  onEdit: () => void
  onDelete: () => void
}) {
  const { snapshots, unit, today, onEdit, onDelete } = props
  const goal = goalInDisplayUnit(props.goal, unit)
  const pace = goalPace(snapshots, goal, today)
  const progress = goalProgress(snapshots, goal)
  if (!pace) return null
  const text = goalCardText(goal, pace, progress, unit)
  const pct = Math.floor((progress?.fraction ?? 0) * 100)

  return (
    <div className="card" role="group" aria-label={text.title}>
      <div style={{ fontWeight: 600 }}>{text.title}</div>
      <div style={{ marginTop: 2 }}>{text.status}</div>
      {text.detail && <div style={{ color: CHART.textSecondary, fontSize: '0.9em', marginTop: 2 }}>{text.detail}</div>}
      {progress && (
        <>
          <div
            role="progressbar"
            aria-label="Progress since the goal was set"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            style={{ height: 8, borderRadius: 4, background: METER_TRACK, overflow: 'hidden', marginTop: 10 }}
          >
            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 4, background: METER_FILL }} />
          </div>
          <div style={{ color: CHART.textSecondary, fontSize: '0.85em', marginTop: 4 }}>{text.progress}</div>
        </>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button type="button" onClick={onEdit} aria-label={`Edit goal: ${text.title}`}>
          Edit
        </button>
        <button type="button" onClick={onDelete} aria-label={`Delete goal: ${text.title}`}>
          Delete
        </button>
      </div>
    </div>
  )
}

function GoalForm(props: {
  initial: GoalFormValues
  latest: SnapshotData | undefined
  unit: DistanceUnit
  submitLabel: string
  onSubmit: (target: GoalTarget) => Promise<void>
  onCancel: () => void
}) {
  const { initial, latest, unit, submitLabel, onSubmit, onCancel } = props
  const id = useId()
  const [values, setValues] = useState<GoalFormValues>(initial)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const result = useMemo(() => goalFromForm(values, unit), [values, unit])
  const errors = showErrors && result.errors ? result.errors : {}
  const info = metricInfo(unit)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!result.data) return setShowErrors(true)
    setSaving(true)
    try {
      await onSubmit(result.data)
    } finally {
      setSaving(false)
    }
  }

  const fieldStyle = { width: '100%', boxSizing: 'border-box', padding: '4px 6px' } as const
  const error = (key: keyof GoalFormValues) =>
    errors[key] && (
      <div id={`${id}-${key}-error`} style={{ color: '#c62828', fontSize: '0.85em' }}>
        {errors[key]}
      </div>
    )
  const m = values.metric
  const isLevel = m === 'level'
  const stat = isLevel ? 'totalXp' : m
  const targetLabel = isLevel ? 'Target level' : info[stat].unit ? `Target (${info[stat].unit})` : 'Target'
  const levelXp = isLevel ? totalXpForLevel(Number(values.target.trim())) : null

  return (
    <form onSubmit={submit} noValidate aria-label={submitLabel} style={{ display: 'grid', gap: 8 }}>
      <label>
        <span style={{ display: 'block', fontSize: '0.9em' }}>Stat</span>
        <select value={m} onChange={(e) => setValues((v) => ({ ...v, metric: e.target.value as GoalFormValues['metric'] }))} style={fieldStyle}>
          {METRICS.map((metric) => (
            <option key={metric} value={metric}>
              {info[metric].label}
            </option>
          ))}
          <option value="level">Level</option>
        </select>
      </label>
      <div>
        <label htmlFor={`${id}-target`} style={{ display: 'block', fontSize: '0.9em' }}>
          {targetLabel}
          {latest && (
            <span style={{ color: '#888' }}>
              {' '}
              (now {isLevel ? `level ${latest.level}, ${fmtFull(latest.totalXp)} XP` : fmtFull(latest[stat], info[stat].decimals)})
            </span>
          )}
        </label>
        <input
          id={`${id}-target`}
          inputMode={m === 'distanceKm' ? 'decimal' : 'numeric'}
          value={values.target}
          onChange={(e) => setValues((v) => ({ ...v, target: e.target.value }))}
          aria-invalid={!!errors.target}
          aria-describedby={errors.target ? `${id}-target-error` : undefined}
          style={fieldStyle}
        />
        {error('target')}
        {levelXp !== null && !errors.target && (
          <div style={{ color: '#666', fontSize: '0.85em' }}>
            = {fmtFull(levelXp)} total XP{Number(values.target) >= RESEARCH_FROM_LEVEL ? ', plus its Level-Up Research' : ''}
          </div>
        )}
      </div>
      <div>
        <label htmlFor={`${id}-date`} style={{ display: 'block', fontSize: '0.9em' }}>
          By
        </label>
        <input
          id={`${id}-date`}
          type="date"
          value={values.targetDate}
          onChange={(e) => setValues((v) => ({ ...v, targetDate: e.target.value }))}
          aria-invalid={!!errors.targetDate}
          aria-describedby={errors.targetDate ? `${id}-targetDate-error` : undefined}
          style={fieldStyle}
        />
        {error('targetDate')}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  )
}
