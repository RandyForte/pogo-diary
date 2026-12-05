import { useId, useMemo, useState } from 'react'
import type { SnapshotData } from './snapshot'
import { METRICS, type Metric } from './stats'
import {
  type GameEvent,
  type EventData,
  type EventFormValues,
  EVENT_PRESETS,
  eventComparison,
  eventFormFromEvent,
  eventFromForm,
  presetEnd,
  sortEvents,
} from './events'
import { comparisonView, fmtEventDates } from './dashboardData'
import type { DistanceUnit } from './parse'
import { CHART } from './charts/theme'

interface Props {
  /** All events (they're game-wide, not per trainer) */
  events: GameEvent[]
  /** The selected trainer's snapshots, in the display unit */
  snapshots: SnapshotData[]
  unit: DistanceUnit
  onSave: (data: EventData, id: string | null) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

const SHORT: Record<Metric, string> = { distanceKm: 'Distance', pokemonCaught: 'Caught', pokestopsVisited: 'Stops', totalXp: 'XP' }
const th = { padding: '2px 8px', textAlign: 'right' as const, fontWeight: 600 }
const td = { padding: '2px 8px', textAlign: 'right' as const }
const left = { textAlign: 'left' as const }

/** Event list + add/edit/delete, and per-day rates during events vs other days for the selected trainer */
export function EventsSection({ events, snapshots, unit, onSave, onDelete }: Props) {
  /** 'new' = adding, an event id = editing it, null = closed */
  const [editing, setEditing] = useState<string | null>(null)
  const editingEvent = events.find((e) => e.id === editing)
  const view = useMemo(
    () => (events.length > 0 && snapshots.length > 1 ? comparisonView(eventComparison(snapshots, events), unit) : null),
    [events, snapshots, unit],
  )
  const newestFirst = sortEvents(events).reverse()

  const save = async (data: EventData) => {
    await onSave(data, editing === 'new' ? null : editing)
    setEditing(null)
  }

  return (
    <section aria-label="Events" className="card" style={{ textAlign: 'left', marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h3 style={{ margin: 0 }}>Events</h3>
        {editing === null && (
          <button type="button" onClick={() => setEditing('new')}>
            Add event
          </button>
        )}
      </div>
      <p style={{ color: CHART.textSecondary, fontSize: '0.9em', margin: '4px 0 8px' }}>
        Mark in-game events to see them along the top of the charts and compare your pace during them with other days.
      </p>

      {editing === 'new' && <EventForm submitLabel="Add event" initial={{ name: '', startDate: '', endDate: '' }} onSubmit={save} onCancel={() => setEditing(null)} />}

      {newestFirst.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} aria-label="Event list">
          {newestFirst.map((e) =>
            editing === e.id && editingEvent ? (
              <li key={e.id}>
                <EventForm submitLabel="Save event" initial={eventFormFromEvent(editingEvent)} onSubmit={save} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <li key={e.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', padding: '4px 0', borderTop: `1px solid ${CHART.grid}` }}>
                <span style={{ flex: '1 1 200px' }}>
                  <strong>{e.name}</strong> <span style={{ color: CHART.textSecondary }}>· {fmtEventDates(e)}</span>
                </span>
                <span style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setEditing(e.id)} aria-label={`Edit event ${e.name}, ${fmtEventDates(e)}`}>
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete event ${e.name}, ${fmtEventDates(e)}`}
                    onClick={() => {
                      if (window.confirm(`Delete the event “${e.name}”?`)) void onDelete(e.id)
                    }}
                  >
                    Delete
                  </button>
                </span>
              </li>
            ),
          )}
        </ul>
      )}

      {view && (
        <div aria-label="Events compared with other days" role="group" style={{ marginTop: 12 }}>
          <h4 style={{ margin: '0 0 2px' }}>During events vs other days</h4>
          <div style={{ color: CHART.textSecondary, fontSize: '0.85em', marginBottom: 4 }}>{view.basis}</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums', fontSize: '0.9em' }}>
              <thead>
                <tr>
                  <th style={{ ...th, ...left }}>Per day</th>
                  <th style={th}>During events</th>
                  <th style={th}>Other days</th>
                  <th style={th}>×</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.metric}>
                    <td style={{ ...td, ...left }}>{r.label}</td>
                    <td style={td}>{r.during}</td>
                    <td style={td}>{r.other}</td>
                    <td style={td}>{r.ratio}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 style={{ margin: '12px 0 2px' }}>Each event vs other days</h4>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums', fontSize: '0.9em' }}>
              <thead>
                <tr>
                  <th style={{ ...th, ...left }}>Event</th>
                  <th style={{ ...th, ...left }}>Measured by</th>
                  {METRICS.map((m) => (
                    <th key={m} style={th}>
                      {SHORT[m]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.perEvent.map((p, i) => (
                  <tr key={`${p.name}-${p.dates}-${i}`}>
                    <td style={{ ...td, ...left }}>
                      {p.name}
                      <div style={{ color: CHART.textSecondary, fontSize: '0.85em' }}>{p.dates}</div>
                    </td>
                    <td style={{ ...td, ...left }}>{p.gap ?? <span style={{ color: CHART.textSecondary }}>no matching gap</span>}</td>
                    {METRICS.map((m) => (
                      <td key={m} style={td}>
                        {p.ratios[m]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.tip && <p style={{ fontSize: '0.85em', margin: '8px 0 0' }}>{view.tip}</p>}
        </div>
      )}
    </section>
  )
}

function EventForm(props: { initial: EventFormValues; submitLabel: string; onSubmit: (data: EventData) => Promise<void>; onCancel: () => void }) {
  const { initial, submitLabel, onSubmit, onCancel } = props
  const id = useId()
  const [values, setValues] = useState<EventFormValues>(initial)
  /** Length of the chosen preset, so picking a start date fills in the end */
  const [presetDays, setPresetDays] = useState<number | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const result = useMemo(() => eventFromForm(values), [values])
  const errors = showErrors && result.errors ? result.errors : {}

  const endFor = (start: string, days: number | null) => (days && days > 1 && start ? presetEnd(start, days) : days ? '' : null)

  const pickPreset = (name: string) => {
    const preset = EVENT_PRESETS.find((p) => p.name === name)
    if (!preset) return
    setPresetDays(preset.days)
    setValues((v) => ({ ...v, name: preset.name, endDate: endFor(v.startDate, preset.days) ?? v.endDate }))
  }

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

  const field = { width: '100%', boxSizing: 'border-box' as const, padding: '4px 6px' }
  const error = (key: keyof EventFormValues) =>
    errors[key] && (
      <div id={`${id}-${key}-error`} style={{ color: '#c62828', fontSize: '0.85em' }}>
        {errors[key]}
      </div>
    )
  const input = (key: keyof EventFormValues, label: string, type: 'text' | 'date', hint?: string, onChange?: (v: string) => void) => (
    <div style={{ flex: '1 1 160px' }}>
      <label htmlFor={`${id}-${key}`} style={{ display: 'block', fontSize: '0.9em' }}>
        {label}
        {hint && <span style={{ color: '#888' }}> ({hint})</span>}
      </label>
      <input
        id={`${id}-${key}`}
        type={type}
        value={values[key]}
        onChange={(e) => (onChange ? onChange(e.target.value) : setValues((v) => ({ ...v, [key]: e.target.value })))}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${id}-${key}-error` : undefined}
        style={field}
      />
      {error(key)}
    </div>
  )

  return (
    <form onSubmit={submit} noValidate aria-label={submitLabel} style={{ display: 'grid', gap: 8, padding: '8px 0' }}>
      <label>
        <span style={{ display: 'block', fontSize: '0.9em' }}>Preset</span>
        <select value="" onChange={(e) => pickPreset(e.target.value)} style={field}>
          <option value="">Pick one to fill in the name…</option>
          {EVENT_PRESETS.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} ({p.days} {p.days === 1 ? 'day' : 'days'})
            </option>
          ))}
        </select>
      </label>
      {input('name', 'Name', 'text')}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {input('startDate', 'Start', 'date', undefined, (start) =>
          setValues((v) => ({ ...v, startDate: start, endDate: endFor(start, presetDays) ?? v.endDate })),
        )}
        {input('endDate', 'End', 'date', 'blank for one day')}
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
