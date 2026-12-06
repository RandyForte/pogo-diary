import { useRef, useState } from 'react'
import type { Snapshot } from './snapshot'
import type { Goal } from './goals'
import type { GameEvent } from './events'
import { buildBackup, backupFileName, parseBackup, mergeBackup, mergeGoals, mergeEvents } from './backup'
import { putSnapshots, clearSnapshots, putGoals, clearGoals, putEvents, clearEvents } from './storage'
import { useSettings, type Settings } from './settings'
import { downloadFile } from './download'
import { WEEKDAYS, isTime, weeklyReminderIcs, type Weekday } from './reminder'

const newUid = () =>
  `${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now().toString(36)}@pogo-diary`

interface Props {
  snapshots: Snapshot[]
  goals: Goal[]
  events: GameEvent[]
  /** Reload snapshots from storage after an import or clear */
  onDataChanged: () => Promise<void>
}

/** Settings plus backup: export, import (merge, skip duplicates) and clear all */
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** "3 snapshots, 1 goal and 2 events" (zero counts after the first left out) */
const listCounts = (snapshots: number, goals: number, events: number) => {
  const parts = [count(snapshots, 'snapshot'), ...(goals ? [count(goals, 'goal')] : []), ...(events ? [count(events, 'event')] : [])]
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

export function DataPanel({ snapshots, goals, events, onDataChanged }: Props) {
  const { settings, update } = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [reminderDay, setReminderDay] = useState<Weekday>(0)
  const [reminderTime, setReminderTime] = useState('19:00')
  const [reminderMessage, setReminderMessage] = useState<string | null>(null)

  const downloadReminder = () => {
    const appUrl = new URL(import.meta.env.BASE_URL, window.location.href).href
    const ics = weeklyReminderIcs({ weekday: reminderDay, time: reminderTime, appUrl, now: new Date(), uid: newUid() })
    downloadFile(ics, 'pogo-diary-reminder.ics', 'text/calendar')
    setReminderMessage(`Downloaded. Open the file to add a reminder every ${WEEKDAYS[reminderDay]} at ${reminderTime} to your calendar.`)
  }

  const exportAll = () => {
    downloadFile(JSON.stringify(buildBackup(snapshots, goals, events), null, 2), backupFileName(), 'application/json')
    setMessage({ text: `Exported ${listCounts(snapshots.length, goals.length, events.length)}.` })
  }

  const importFile = async (file: File) => {
    const parsed = parseBackup(await file.text())
    if (!parsed.ok) return setMessage({ text: parsed.error, error: true })
    const { toAdd, duplicates } = mergeBackup(snapshots, parsed.snapshots)
    const goalMerge = mergeGoals(goals, parsed.goals)
    const eventMerge = mergeEvents(events, parsed.events)
    try {
      await putSnapshots(toAdd)
      await putGoals(goalMerge.toAdd)
      await putEvents(eventMerge.toAdd)
      await onDataChanged()
    } catch (err) {
      console.error('Import failed:', err)
      return setMessage({ text: 'Could not save the imported snapshots in this browser.', error: true })
    }
    const parts = [`Imported ${listCounts(toAdd.length, goalMerge.toAdd.length, eventMerge.toAdd.length)}`]
    const dupes = duplicates + goalMerge.duplicates + eventMerge.duplicates
    if (dupes) parts.push(`skipped ${dupes} already in your diary`)
    if (parsed.invalid) parts.push(`skipped ${parsed.invalid} unreadable`)
    setMessage({ text: `${parts.join(', ')}.` })
  }

  const clearAll = async () => {
    const what = listCounts(snapshots.length, goals.length, events.length)
    if (!window.confirm(`Delete all ${what} from this browser? Export a backup first if you might want them back.`)) return
    await clearSnapshots()
    await clearGoals()
    await clearEvents()
    await onDataChanged()
    setMessage({ text: 'All snapshots, goals and events deleted.' })
  }

  return (
    <section aria-label="Settings and data" className="card" style={{ maxWidth: 600, margin: '40px auto 0', textAlign: 'left' }}>
      <h2 style={{ marginTop: 0 }}>Settings &amp; data</h2>

      <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
        <label>
          Screenshot date format{' '}
          <select value={settings.dateFormat} onChange={(e) => update({ dateFormat: e.target.value as Settings['dateFormat'] })}>
            <option value="auto">Auto-detect</option>
            <option value="MDY">Month first (7/14/2016)</option>
            <option value="DMY">Day first (14/7/2016)</option>
          </select>
          <div style={{ color: '#666', fontSize: '0.85em' }}>
            Used to read the start date. Auto-detect guesses month-first for “/” and day-first for “-” or “.”.
          </div>
        </label>
        <label>
          <input type="checkbox" checked={settings.autoSave} onChange={(e) => update({ autoSave: e.target.checked })} /> Save
          screenshots automatically when everything reads cleanly
          <div style={{ color: '#666', fontSize: '0.85em' }}>
            Otherwise each one waits for you to check it. Anything unusual (a new name, a total going down, a date from
            the file) always asks first.
          </div>
        </label>
        <label>
          Distance unit{' '}
          <select value={settings.distanceUnit} onChange={(e) => update({ distanceUnit: e.target.value as Settings['distanceUnit'] })}>
            <option value="km">Kilometres (km)</option>
            <option value="mi">Miles (mi)</option>
          </select>
        </label>
      </div>

      <h3 style={{ marginBottom: 4 }}>Weekly reminder</h3>
      <p style={{ color: '#666', fontSize: '0.9em', marginTop: 0 }}>
        A repeating event for your calendar app, so you remember to add a screenshot each week. Weekly uploads keep the
        charts and goals meaningful.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 8 }}>
        <label>
          <span style={{ display: 'block', fontSize: '0.9em' }}>Day</span>
          <select value={reminderDay} onChange={(e) => setReminderDay(Number(e.target.value) as Weekday)} style={{ height: 44, boxSizing: 'border-box' }}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span style={{ display: 'block', fontSize: '0.9em' }}>Time</span>
          <input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} style={{ height: 44, boxSizing: 'border-box' }} />
        </label>
        <button type="button" onClick={downloadReminder} disabled={!isTime(reminderTime)}>
          Add to calendar (.ics)
        </button>
      </div>
      {reminderMessage && (
        <p role="status" style={{ marginBottom: 0 }}>
          {reminderMessage}
        </p>
      )}

      <h3 style={{ marginBottom: 4 }}>Install</h3>
      <p style={{ color: '#666', fontSize: '0.9em', marginTop: 0 }}>
        PoGo Diary can be installed like an app and works offline once it has read a screenshot. Android and desktop
        Chrome/Edge: “Install app” in the browser menu. iPhone/iPad: Share → Add to Home Screen.
      </p>

      <h3 style={{ marginBottom: 4 }}>Your data</h3>
      <p style={{ color: '#666', fontSize: '0.9em', marginTop: 0 }}>
        Snapshots, goals and events are stored only in this browser. Export a backup now and then; clearing site data deletes them.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" onClick={exportAll} disabled={snapshots.length === 0 && goals.length === 0 && events.length === 0}>
          Export backup
        </button>
        <button type="button" onClick={() => fileRef.current?.click()}>
          Import backup
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          aria-label="Backup file"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void importFile(file)
          }}
        />
        <button type="button" onClick={clearAll} disabled={snapshots.length === 0 && goals.length === 0 && events.length === 0} style={{ marginLeft: 'auto' }}>
          Delete all data
        </button>
      </div>
      {message && (
        <p role={message.error ? 'alert' : 'status'} style={{ color: message.error ? '#c62828' : undefined, marginBottom: 0 }}>
          {message.text}
        </p>
      )}
    </section>
  )
}
