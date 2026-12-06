import { useState, useRef, useMemo, useEffect, type DragEvent } from 'react'
import { recognizeScreenshot, type OcrResult } from './ocr'
import { extractFields } from './extract'
import { fillFromLevels } from './levels'
import { type Snapshot, type SnapshotData, formFromFields, formFromSnapshot, todayIso, suggestTrainerName } from './snapshot'
import { type PhotoDate, photoDate, photoDateHint } from './photoDate'
import { autoSaveCheck } from './autoSave'
import {
  listSnapshots,
  addSnapshot,
  updateSnapshot,
  deleteSnapshot,
  listGoals,
  addGoal,
  updateGoal,
  deleteGoal,
  listEvents,
  addEvent,
  updateEvent,
  deleteEvent,
} from './storage'
import type { Goal, GoalData } from './goals'
import type { GameEvent, EventData } from './events'
import { SnapshotForm } from './SnapshotForm'
import { SnapshotList } from './SnapshotList'
import { Dashboard } from './Dashboard'
import { DataPanel } from './DataPanel'
import { ScreenshotPreview } from './ScreenshotPreview'
import { OcrDebug } from './OcrDebug'
import { SettingsProvider, useSettings } from './settings'
import { startServiceWorker } from './serviceWorker'

/** A screenshot waiting to be read and confirmed */
interface QueueItem {
  id: string
  name: string
  dataUrl: string
  status: 'waiting' | 'reading' | 'ready' | 'error'
  result?: OcrResult
  /** When the screenshot was taken (metadata / file name / file date); null = not found, use today */
  taken: PhotoDate | null
  /** Why it wasn't saved automatically (shown above the confirm form); set once checked */
  needsCheck?: string[]
}

let nextId = 0

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

const readBytes = (file: File) =>
  typeof file.arrayBuffer === 'function'
    ? file.arrayBuffer().then((b) => new Uint8Array(b))
    : new Promise<Uint8Array>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(file)
      })

/** Capture date for a picked file; never fails the upload (no date → today) */
const takenOn = async (file: File): Promise<PhotoDate | null> => {
  try {
    return photoDate({ bytes: await readBytes(file), name: file.name, lastModified: file.lastModified }, todayIso())
  } catch (err) {
    console.warn('Could not read the screenshot date:', err)
    return null
  }
}

const imagesOnly = (files: Iterable<File>) => [...files].filter((f) => f.type.startsWith('image/'))

function AppMain() {
  const { settings } = useSettings()
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [showBoxes, setShowBoxes] = useState<boolean>(false)
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [goals, setGoals] = useState<Goal[]>([])
  const [events, setEvents] = useState<GameEvent[]>([])
  /** Set when a new version has been downloaded: calling it switches over and reloads */
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null)
  /** Snapshots saved without the form since the last batch of screenshots was added (for Undo / Edit) */
  const [autoSaved, setAutoSaved] = useState<Snapshot[]>([])
  const autoChecked = useRef(new Set<string>())
  const [editingId, setEditingId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const editing = snapshots.find((s) => s.id === editingId) ?? null

  /** The screenshot being confirmed is always the first in the queue */
  const current = queue[0] ?? null
  // What was read, plus a level / XP worked out from the level table when the screenshot doesn't show it
  const filledFields = useMemo(
    () =>
      current?.result
        ? fillFromLevels(extractFields(current.result.words, { dateOrder: settings.dateFormat }), current.taken?.date ?? todayIso())
        : null,
    [current?.result, current?.taken, settings.dateFormat],
  )
  const fields = filledFields?.fields ?? null
  // Worked out once per screenshot (not on every save), so the form's initial values stay put
  const nameSuggestion = useMemo(
    () => (fields ? suggestTrainerName(fields.trainerName, snapshots) : null),
    [fields],
  )

  const reloadSnapshots = async () => {
    try {
      setSnapshots(await listSnapshots())
    } catch (err) {
      console.error('Loading snapshots failed:', err)
      setError('Could not load saved snapshots from this browser.')
    }
  }

  const reloadGoals = async () => {
    try {
      setGoals(await listGoals())
    } catch (err) {
      console.error('Loading goals failed:', err)
      setError('Could not load saved goals from this browser.')
    }
  }

  const reloadEvents = async () => {
    try {
      setEvents(await listEvents())
    } catch (err) {
      console.error('Loading events failed:', err)
      setError('Could not load saved events from this browser.')
    }
  }

  useEffect(() => {
    void reloadSnapshots()
    void reloadGoals()
    void reloadEvents()
    startServiceWorker((apply) => setApplyUpdate(() => apply))
  }, [])

  // ── 7.1 Adding screenshots: picker (multiple), paste, drag-and-drop ──────

  const addFiles = async (files: Iterable<File>) => {
    const images = imagesOnly(files)
    if (images.length === 0) {
      setError('Those files are not images. Add screenshots (PNG or JPEG).')
      return
    }
    setError(null)
    setNotice(null)
    setAutoSaved([])
    try {
      const items = await Promise.all(
        images.map(
          async (f): Promise<QueueItem> => ({
            id: `shot-${nextId++}`,
            name: f.name,
            dataUrl: await readAsDataUrl(f),
            status: 'waiting',
            taken: await takenOn(f),
          }),
        ),
      )
      setQueue((q) => [...q, ...items])
    } catch (err) {
      console.error('Reading files failed:', err)
      setError('Could not read those files.')
    }
  }

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const images = imagesOnly(e.clipboardData?.files ?? [])
      if (images.length === 0) return // ordinary text paste into an input
      e.preventDefault()
      void addFiles(images)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const dropHandlers = {
    onDragEnter: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      dragDepth.current++
      setDragging(true)
    },
    onDragOver: (e: DragEvent) => {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault() // allow dropping
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragging(false)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      void addFiles(e.dataTransfer.files)
    },
  }

  // OCR the queue one screenshot at a time, in order (one worker, reused)
  useEffect(() => {
    if (queue.some((i) => i.status === 'reading')) return
    const next = queue.find((i) => i.status === 'waiting')
    if (!next) return
    const set = (patch: Partial<QueueItem>) => setQueue((q) => q.map((i) => (i.id === next.id ? { ...i, ...patch } : i)))
    set({ status: 'reading' })
    recognizeScreenshot(next.dataUrl)
      .then((result) => set({ status: 'ready', result }))
      .catch((err) => {
        console.error('OCR processing error:', err)
        set({ status: 'error' })
      })
  }, [queue])

  const dropCurrent = () => setQueue((q) => q.slice(1))

  // 10d: save a cleanly read screenshot straight away; otherwise keep the form, with the reasons
  useEffect(() => {
    if (!current || current.status !== 'ready' || !fields || !nameSuggestion || autoChecked.current.has(current.id)) return
    autoChecked.current.add(current.id)
    if (!settings.autoSave) return
    const check = autoSaveCheck({ fields, taken: current.taken, name: nameSuggestion, saved: snapshots, today: todayIso() })
    if (!check.ok) {
      setQueue((q) => q.map((i) => (i.id === current.id ? { ...i, needsCheck: check.reasons } : i)))
      return
    }
    addSnapshot(check.data)
      .then((saved) => {
        setSnapshots((list) => [...list, saved])
        setAutoSaved((list) => [...list, saved])
        setNotice(null)
        setQueue((q) => q.filter((i) => i.id !== current.id))
      })
      .catch((err) => {
        console.error('Auto-saving snapshot failed:', err)
        setQueue((q) => q.map((i) => (i.id === current.id ? { ...i, needsCheck: ['Could not save it automatically.'] } : i)))
      })
  }, [current, fields, nameSuggestion, snapshots, settings.autoSave])

  const undoAutoSave = async (id: string) => {
    await remove(id)
    setAutoSaved((list) => list.filter((s) => s.id !== id))
  }

  // Bring the edit form into view (it lives in the saved list, further down)
  useEffect(() => {
    if (editingId) document.getElementById('edit-snapshot')?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }, [editingId])
  const remaining = queue.length - 1
  const moreText = remaining > 0 ? ` ${remaining} more ${remaining === 1 ? 'screenshot' : 'screenshots'} to check.` : ''

  // ── Snapshots ────────────────────────────────────────────────────────────

  const saveNew = async (data: SnapshotData) => {
    try {
      const saved = await addSnapshot(data)
      setSnapshots((list) => [...list, saved])
      setNotice(`Saved snapshot for ${saved.trainerName} on ${saved.capturedOn}${saved.capturedTime ? ` at ${saved.capturedTime}` : ''}.${moreText}`)
      dropCurrent()
    } catch (err) {
      console.error('Saving snapshot failed:', err)
      setError('Could not save the snapshot in this browser.')
    }
  }

  const saveEdit = async (data: SnapshotData) => {
    if (!editingId) return
    try {
      const saved = await updateSnapshot(editingId, data)
      setSnapshots((list) => list.map((s) => (s.id === saved.id ? saved : s)))
      setEditingId(null)
      setNotice(`Updated snapshot for ${saved.trainerName} on ${saved.capturedOn}.`)
    } catch (err) {
      console.error('Updating snapshot failed:', err)
      setError('Could not update the snapshot in this browser.')
    }
  }

  const remove = async (id: string) => {
    try {
      await deleteSnapshot(id)
      setSnapshots((list) => list.filter((s) => s.id !== id))
      if (editingId === id) setEditingId(null)
    } catch (err) {
      console.error('Deleting snapshot failed:', err)
      setError('Could not delete the snapshot in this browser.')
    }
  }

  // ── Goals ────────────────────────────────────────────────────────────────

  const saveGoal = async (data: GoalData, id: string | null) => {
    try {
      const saved = id ? await updateGoal(id, data) : await addGoal(data)
      setGoals((list) => (id ? list.map((g) => (g.id === id ? saved : g)) : [...list, saved]))
    } catch (err) {
      console.error('Saving goal failed:', err)
      setError('Could not save the goal in this browser.')
    }
  }

  const removeGoal = async (id: string) => {
    try {
      await deleteGoal(id)
      setGoals((list) => list.filter((g) => g.id !== id))
    } catch (err) {
      console.error('Deleting goal failed:', err)
      setError('Could not delete the goal in this browser.')
    }
  }

  // ── Events ───────────────────────────────────────────────────────────────

  const saveEvent = async (data: EventData, id: string | null) => {
    try {
      const saved = id ? await updateEvent(id, data) : await addEvent(data)
      setEvents((list) => (id ? list.map((e) => (e.id === id ? saved : e)) : [...list, saved]))
    } catch (err) {
      console.error('Saving event failed:', err)
      setError('Could not save the event in this browser.')
    }
  }

  const removeEvent = async (id: string) => {
    try {
      await deleteEvent(id)
      setEvents((list) => list.filter((e) => e.id !== id))
    } catch (err) {
      console.error('Deleting event failed:', err)
      setError('Could not delete the event in this browser.')
    }
  }

  return (
    <div className="app" {...dropHandlers}>
      {dragging && (
        <div className="drop-overlay" aria-hidden>
          Drop screenshots to add them
        </div>
      )}

      {applyUpdate && (
        <div role="status" className="banner banner-ok update-banner">
          A new version of PoGo Diary is available.{' '}
          <button type="button" onClick={applyUpdate}>
            Reload
          </button>
        </div>
      )}

      <h1>PoGo Diary</h1>
      <p>Track your Pokémon GO stats from profile screenshots. Everything stays on this device.</p>

      <div className="add-zone">
        <button type="button" onClick={() => fileInputRef.current?.click()}>
          Add screenshots
        </button>
        <div className="add-hint">or drag them here, or paste one</div>
        <input
          type="file"
          ref={fileInputRef}
          multiple
          aria-label="Screenshot files"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = '' // allow picking the same file again
            void addFiles(files)
          }}
          accept="image/*"
          style={{ display: 'none' }}
        />
      </div>

      {notice && (
        <div role="status" className="banner banner-ok">
          {notice}
        </div>
      )}

      {autoSaved.length > 0 && (
        <div role="status" aria-label="Saved automatically" className="banner banner-ok" style={{ textAlign: 'left' }}>
          <strong>Saved automatically</strong> (everything read cleanly):
          <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
            {autoSaved.map((s) => {
              const when = `${s.capturedOn}${s.capturedTime ? ` ${s.capturedTime}` : ''}`
              return (
                <li key={s.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px', marginTop: 4 }}>
                  <span style={{ flex: '1 1 160px' }}>
                    {s.trainerName} · {when}
                  </span>
                  <button type="button" onClick={() => setEditingId(s.id)} aria-label={`Edit auto-saved snapshot from ${when}`}>
                    Edit
                  </button>
                  <button type="button" onClick={() => void undoAutoSave(s.id)} aria-label={`Undo auto-saved snapshot from ${when}`}>
                    Undo
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {error && (
        <div role="alert" className="banner banner-error">
          {error}
        </div>
      )}

      {current && (
        <section aria-label="Screenshot to check">
          <h2>
            Check screenshot{queue.length > 1 && <span className="muted">{` (1 of ${queue.length})`}</span>}
          </h2>
          <div className="review">
            <ScreenshotPreview
              src={current.dataUrl}
              words={showBoxes ? current.result?.words : undefined}
              ocrSize={current.result?.size}
            />

            <div className="review-side">
              {(current.status === 'waiting' || current.status === 'reading') && <p role="status">Reading the screenshot…</p>}

              {current.status === 'error' && (
                <div>
                  <p role="alert">Could not read this screenshot.</p>
                  <button type="button" onClick={dropCurrent}>
                    Skip it
                  </button>
                </div>
              )}

              {fields && (
                <section aria-label="Confirm snapshot">
                  <h3 style={{ marginTop: 0 }}>Check the values, then save</h3>
                  {current.needsCheck && (
                    <div role="note" aria-label="Why it needs a check" className="banner banner-info" style={{ textAlign: 'left', margin: '0 0 10px' }}>
                      Not saved automatically:
                      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                        {current.needsCheck.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <SnapshotForm
                    key={`${current.id}-${settings.distanceUnit}`}
                    initial={{
                      ...formFromFields(fields, current.taken?.date, settings.distanceUnit, current.taken?.time ?? ''),
                      trainerName: nameSuggestion?.name ?? '',
                    }}
                    hints={{
                      capturedOn: photoDateHint(current.taken),
                      ...(current.taken?.time ? { capturedTime: photoDateHint(current.taken) } : {}),
                      ...(filledFields?.filled.includes('level') ? { level: 'worked out from the XP' } : {}),
                      ...(filledFields?.filled.includes('levelXp')
                        ? { levelXpCurrent: 'worked out from level and total XP' }
                        : {}),
                      ...(filledFields?.filled.includes('totalXp') ? { totalXp: 'worked out from level and XP bar' } : {}),
                      ...(nameSuggestion?.reason === 'saved-trainer'
                        ? { trainerName: 'not read from the screenshot; your saved trainer' }
                        : nameSuggestion?.reason === 'matched-saved'
                          ? { trainerName: `matched to your saved trainer; read as “${fields.trainerName}”` }
                          : {}),
                    }}
                    others={snapshots}
                    submitLabel="Save snapshot"
                    onSubmit={saveNew}
                    onCancel={dropCurrent}
                    cancelLabel={remaining > 0 ? 'Skip' : 'Cancel'}
                  />
                </section>
              )}
            </div>
          </div>

          {queue.length > 1 && (
            <div aria-label="Up next" role="list" className="queue">
              {queue.slice(1).map((item) => (
                <div role="listitem" key={item.id} className="queue-item" title={item.name}>
                  <img src={item.dataUrl} alt={item.name} />
                  <span className="muted">{item.status === 'ready' ? 'Read' : item.status === 'error' ? 'Error' : 'Waiting'}</span>
                </div>
              ))}
            </div>
          )}

          {current.result && <OcrDebug result={current.result} showBoxes={showBoxes} onShowBoxesChange={setShowBoxes} />}
        </section>
      )}

      {snapshots.length > 0 && (
        <div style={{ marginTop: 32 }}>
          <Dashboard
            snapshots={snapshots}
            goals={goals}
            onSaveGoal={saveGoal}
            onDeleteGoal={removeGoal}
            events={events}
            onSaveEvent={saveEvent}
            onDeleteEvent={removeEvent}
          />
        </div>
      )}

      <section aria-label="Saved snapshots" style={{ marginTop: 40 }}>
        <h2>Saved snapshots</h2>
        {editing && (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
            <section id="edit-snapshot" aria-label="Edit snapshot" style={{ width: "min(100%, 420px)" }}>
              <h3>Edit snapshot</h3>
              <SnapshotForm
                key={`${editing.id}-${settings.distanceUnit}`}
                initial={formFromSnapshot(editing, settings.distanceUnit)}
                others={snapshots.filter((s) => s.id !== editing.id)}
                submitLabel="Save changes"
                onSubmit={saveEdit}
                onCancel={() => setEditingId(null)}
              />
            </section>
          </div>
        )}
        <SnapshotList snapshots={snapshots} onEdit={setEditingId} onDelete={remove} />
      </section>

      <DataPanel
        snapshots={snapshots}
        goals={goals}
        events={events}
        onDataChanged={async () => {
          setEditingId(null)
          await Promise.all([reloadSnapshots(), reloadGoals(), reloadEvents()])
        }}
      />

      <footer className="footer">
        <p>
          PoGo Diary is an unofficial fan tool. It is not affiliated with, endorsed or sponsored by Niantic, Scopely,
          Nintendo, The Pokémon Company or Game Freak. Pokémon and Pokémon GO are trademarks of their respective owners.
        </p>
        <p>Screenshots are read on this device and your snapshots are stored only in this browser. Nothing is uploaded.</p>
      </footer>
    </div>
  )
}

function App() {
  return (
    <SettingsProvider>
      <AppMain />
    </SettingsProvider>
  )
}

export default App
