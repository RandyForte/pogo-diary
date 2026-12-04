import { useRef, useState } from 'react'
import type { Snapshot } from './snapshot'
import { buildBackup, backupFileName, parseBackup, mergeBackup } from './backup'
import { putSnapshots, clearSnapshots } from './storage'
import { useSettings, type Settings } from './settings'

interface Props {
  snapshots: Snapshot[]
  /** Reload snapshots from storage after an import or clear */
  onDataChanged: () => Promise<void>
}

/** Settings plus backup: export, import (merge, skip duplicates) and clear all */
export function DataPanel({ snapshots, onDataChanged }: Props) {
  const { settings, update } = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)

  const exportAll = () => {
    const blob = new Blob([JSON.stringify(buildBackup(snapshots), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = backupFileName()
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    setMessage({ text: `Exported ${snapshots.length} ${snapshots.length === 1 ? 'snapshot' : 'snapshots'}.` })
  }

  const importFile = async (file: File) => {
    const parsed = parseBackup(await file.text())
    if (!parsed.ok) return setMessage({ text: parsed.error, error: true })
    const { toAdd, duplicates } = mergeBackup(snapshots, parsed.snapshots)
    try {
      await putSnapshots(toAdd)
      await onDataChanged()
    } catch (err) {
      console.error('Import failed:', err)
      return setMessage({ text: 'Could not save the imported snapshots in this browser.', error: true })
    }
    const parts = [`Imported ${toAdd.length} ${toAdd.length === 1 ? 'snapshot' : 'snapshots'}`]
    if (duplicates) parts.push(`skipped ${duplicates} already in your diary`)
    if (parsed.invalid) parts.push(`skipped ${parsed.invalid} unreadable`)
    setMessage({ text: `${parts.join(', ')}.` })
  }

  const clearAll = async () => {
    if (!window.confirm(`Delete all ${snapshots.length} snapshots from this browser? Export a backup first if you might want them back.`))
      return
    await clearSnapshots()
    await onDataChanged()
    setMessage({ text: 'All snapshots deleted.' })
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
          Distance unit{' '}
          <select value={settings.distanceUnit} onChange={(e) => update({ distanceUnit: e.target.value as Settings['distanceUnit'] })}>
            <option value="km">Kilometres (km)</option>
            <option value="mi">Miles (mi)</option>
          </select>
        </label>
      </div>

      <h3 style={{ marginBottom: 4 }}>Your data</h3>
      <p style={{ color: '#666', fontSize: '0.9em', marginTop: 0 }}>
        Snapshots are stored only in this browser. Export a backup now and then; clearing site data deletes them.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" onClick={exportAll} disabled={snapshots.length === 0}>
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
        <button type="button" onClick={clearAll} disabled={snapshots.length === 0} style={{ marginLeft: 'auto' }}>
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
