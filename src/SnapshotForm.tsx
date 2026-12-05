import { useId, useMemo, useState } from 'react'
import {
  type FormValues,
  type FormErrors,
  type SnapshotData,
  snapshotFromForm,
  sanityWarnings,
  savedTrainerNames,
} from './snapshot'
import { useSettings } from './settings'

interface FieldDef {
  key: keyof FormValues
  label: string
  type?: 'date' | 'time'
  inputMode?: 'numeric' | 'decimal'
  hint?: string
  /** Blank is normal: no orange "missing" border */
  optional?: boolean
}

const FIELDS: FieldDef[] = [
  { key: 'trainerName', label: 'Trainer name' },
  { key: 'capturedOn', label: 'Captured on', type: 'date' },
  { key: 'capturedTime', label: 'Time', type: 'time', hint: 'optional; for several uploads a day', optional: true },
  { key: 'level', label: 'Level', inputMode: 'numeric' },
  { key: 'levelXpCurrent', label: 'Level XP', inputMode: 'numeric', hint: 'optional; not shown from level 50' },
  { key: 'levelXpRequired', label: 'Level XP needed', inputMode: 'numeric', hint: 'optional' },
  { key: 'distanceKm', label: 'Distance walked', inputMode: 'decimal' },
  { key: 'pokemonCaught', label: 'Pokémon caught', inputMode: 'numeric' },
  { key: 'pokestopsVisited', label: 'PokéStops visited', inputMode: 'numeric' },
  { key: 'totalXp', label: 'Total XP', inputMode: 'numeric' },
  { key: 'startDate', label: 'Start date', type: 'date' },
]

interface Props {
  initial: FormValues
  /** The trainer's other saved snapshots (excluding the one being edited), for sanity warnings */
  others: SnapshotData[]
  submitLabel: string
  onSubmit: (data: SnapshotData) => Promise<void> | void
  onCancel?: () => void
  cancelLabel?: string
  /** Notes beside fields, e.g. where the pre-filled date or name came from (replace the field's own hint) */
  hints?: Partial<Record<keyof FormValues, string>>
}

/** Editable values before saving. Errors block saving; warnings don't. */
export function SnapshotForm({ initial, others, submitLabel, onSubmit, onCancel, cancelLabel = 'Cancel', hints }: Props) {
  const id = useId()
  const unit = useSettings().settings.distanceUnit
  const [values, setValues] = useState<FormValues>(initial)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)

  const result = useMemo(() => snapshotFromForm(values, unit), [values, unit])
  const errors: FormErrors = showErrors && result.errors ? result.errors : {}
  const warnings = useMemo(() => (result.data ? sanityWarnings(result.data, others) : []), [result, others])
  const names = useMemo(() => savedTrainerNames(others), [others])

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

  return (
    <form onSubmit={submit} noValidate style={{ textAlign: 'left', width: '100%', maxWidth: 420 }}>
      {names.length > 0 && (
        <datalist id={`${id}-names`}>
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      )}
      {FIELDS.map(({ key, label, type, inputMode, hint: fieldHint, optional }) => {
        const hint = hints?.[key] ?? fieldHint
        return (
        <div key={key} style={{ marginBottom: 8 }}>
          <label htmlFor={`${id}-${key}`} style={{ display: 'block', fontSize: '0.9em' }}>
            {key === 'distanceKm' ? `${label} (${unit})` : label}
            {hint && <span style={{ color: '#888' }}> ({hint})</span>}
          </label>
          <input
            id={`${id}-${key}`}
            name={key}
            type={type ?? 'text'}
            inputMode={inputMode}
            list={key === 'trainerName' && names.length > 0 ? `${id}-names` : undefined}
            autoComplete={key === 'trainerName' ? 'off' : undefined}
            value={values[key]}
            onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
            aria-invalid={!!errors[key]}
            aria-describedby={errors[key] ? `${id}-${key}-error` : undefined}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '4px 6px',
              fontSize: '1em',
              border: `1px solid ${errors[key] ? '#c62828' : values[key] || optional ? '#bbb' : '#ef6c00'}`,
              borderRadius: 4,
            }}
          />
          {errors[key] && (
            <div id={`${id}-${key}-error`} style={{ color: '#c62828', fontSize: '0.85em' }}>
              {errors[key]}
            </div>
          )}
        </div>
        )
      })}

      {warnings.length > 0 && (
        <div role="status" aria-label="Warnings" style={{ background: '#fff3e0', border: '1px solid #ef6c00', borderRadius: 4, padding: '6px 10px', margin: '10px 0' }}>
          <strong>Double-check:</strong>
          <ul style={{ margin: '4px 0', paddingLeft: 20 }}>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <span style={{ fontSize: '0.85em' }}>You can still save if these are right.</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={saving}>
            {cancelLabel}
          </button>
        )}
      </div>
    </form>
  )
}
