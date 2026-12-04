import React, { useState, useRef, useMemo, useEffect } from 'react'
import { createWorker, PSM } from 'tesseract.js'
import { flattenWords, loadImageData, toCanvas, type OcrWord } from './ocrUtils'
import { prepareForOcr } from './preprocess'
import { extractFields } from './extract'
import { type Snapshot, type SnapshotData, formFromFields, formFromSnapshot } from './snapshot'
import { listSnapshots, addSnapshot, updateSnapshot, deleteSnapshot } from './storage'
import { SnapshotForm } from './SnapshotForm'
import { SnapshotList } from './SnapshotList'
import { Dashboard } from './Dashboard'
import { DataPanel } from './DataPanel'
import { SettingsProvider, useSettings } from './settings'

/** Box colour by Tesseract confidence (0–100) */
const confidenceColor = (c: number) => (c >= 80 ? '#2e7d32' : c >= 60 ? '#ef6c00' : '#c62828')

function AppMain() {
  const { settings } = useSettings()
  const [selectedImage, setSelectedImage] = useState<string | null>(null)
  /** Size of the preprocessed image OCR ran on; word boxes are in these pixel coordinates */
  const [ocrSize, setOcrSize] = useState<{ w: number; h: number } | null>(null)
  const [ocrText, setOcrText] = useState<string>('')
  const [words, setWords] = useState<OcrWord[]>([])
  /** Bumped on each OCR run so the confirm form re-initialises from the new results */
  const [ocrRun, setOcrRun] = useState(0)
  const [showBoxes, setShowBoxes] = useState<boolean>(false)
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fields = useMemo(
    () => (words.length > 0 ? extractFields(words, { dateOrder: settings.dateFormat }) : null),
    [words, settings.dateFormat],
  )
  const editing = snapshots.find((s) => s.id === editingId) ?? null

  const reloadSnapshots = async () => {
    try {
      setSnapshots(await listSnapshots())
    } catch (err) {
      console.error('Loading snapshots failed:', err)
      setError('Could not load saved snapshots from this browser.')
    }
  }

  useEffect(() => {
    void reloadSnapshots()
  }, [])

  const resetScreenshot = () => {
    setSelectedImage(null)
    setOcrSize(null)
    setOcrText('')
    setWords([])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (e) => {
        setSelectedImage(e.target?.result as string)
        setOcrSize(null)
        setOcrText('')
        setWords([])
        setError(null)
        setNotice(null)
      }
      reader.readAsDataURL(file)
    }
  }

  const handleButtonClick = () => {
    fileInputRef.current?.click()
  }

  const processOCR = async () => {
    if (!selectedImage) return

    setIsProcessing(true)
    setError(null)

    try {
      // Create a worker for Tesseract.js
      const worker = await createWorker('eng', 1, {
        logger: (m) => console.log(m),
      })

      // Sparse-text mode finds scattered labels/values (incl. the big level number) far better
      // than the default page layout analysis; see scripts/compare-preprocessing.ts
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })

      // Downscale + darkest-channel grayscale before OCR
      const prepared = prepareForOcr(await loadImageData(selectedImage))

      // Process the image with OCR
      // blocks: true is needed in tesseract.js v6+ to get per-word bounding boxes
      const result = await worker.recognize(toCanvas(prepared), {}, { text: true, blocks: true })

      // Set the OCR text and words to display
      setOcrSize({ w: prepared.width, h: prepared.height })
      setOcrText(result.data.text)
      setWords(flattenWords(result.data.blocks))
      setOcrRun((n) => n + 1)

      // Clean up the worker
      await worker.terminate()
    } catch (err) {
      console.error('OCR processing error:', err)
      setError('Failed to process image with OCR. Please try another image.')
      setOcrText('')
      setWords([])
    } finally {
      setIsProcessing(false)
    }
  }

  const saveNew = async (data: SnapshotData) => {
    try {
      const saved = await addSnapshot(data)
      setSnapshots((list) => [...list, saved])
      resetScreenshot()
      setNotice(`Saved snapshot for ${saved.trainerName} on ${saved.capturedOn}.`)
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

  return (
    <div className="app">
      <h1>PoGo Diary</h1>
      <p>Local-only web app for tracking Pokémon GO stats</p>

      <div>
        <button onClick={handleButtonClick}>Select Pokémon GO Screenshot</button>
        <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" style={{ display: 'none' }} />
      </div>

      {notice && (
        <div role="status" style={{ margin: '10px auto', maxWidth: 600, padding: 10, background: '#e8f5e9', borderRadius: 4 }}>
          {notice}
        </div>
      )}

      {error && (
        <div role="alert" style={{ margin: '10px auto', maxWidth: 600, color: 'red', padding: 10, backgroundColor: '#ffe6e6', borderRadius: 4 }}>
          {error}
        </div>
      )}

      {selectedImage && (
        <div>
          <h2>Selected Screenshot</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, justifyContent: 'center', alignItems: 'flex-start' }}>
            <div style={{ position: 'relative', width: 'min(100%, 360px)' }}>
              <img
                src={selectedImage}
                alt="Selected Pokémon GO screenshot"
                style={{ display: 'block', width: '100%', height: 'auto' }}
              />
              {showBoxes && ocrSize && words.length > 0 && (
                // viewBox in the OCR input's pixels (same aspect ratio as the original), so boxes scale with the displayed image
                <svg
                  data-testid="word-boxes"
                  viewBox={`0 0 ${ocrSize.w} ${ocrSize.h}`}
                  preserveAspectRatio="none"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                >
                  {words.map((w, i) => (
                    <rect
                      key={i}
                      x={w.bbox.x0}
                      y={w.bbox.y0}
                      width={w.bbox.x1 - w.bbox.x0}
                      height={w.bbox.y1 - w.bbox.y0}
                      fill="none"
                      stroke={confidenceColor(w.confidence)}
                      strokeWidth={Math.max(1.5, ocrSize.w / 400)}
                      style={{ pointerEvents: 'all' }}
                    >
                      <title>{`${w.text} (${Math.round(w.confidence)}%)`}</title>
                    </rect>
                  ))}
                </svg>
              )}
            </div>

            <div>
              {!fields && (
                <button onClick={processOCR} disabled={isProcessing}>
                  {isProcessing ? 'Processing OCR...' : 'Run OCR'}
                </button>
              )}

              {fields && (
                <section aria-label="Confirm snapshot">
                  <h3 style={{ marginTop: 0 }}>Check the values, then save</h3>
                  <SnapshotForm
                    key={`${ocrRun}-${settings.distanceUnit}`}
                    initial={formFromFields(fields, undefined, settings.distanceUnit)}
                    others={snapshots}
                    submitLabel="Save snapshot"
                    onSubmit={saveNew}
                    onCancel={resetScreenshot}
                  />
                </section>
              )}
            </div>
          </div>

          {(ocrText || words.length > 0) && (
            <details style={{ marginTop: '20px' }}>
              <summary>Debug: raw OCR output</summary>
              {ocrText && (
                <div style={{ marginTop: '20px' }}>
                  <h3>OCR Output</h3>
                  <pre style={{ backgroundColor: '#f5f5f5', padding: '10px', borderRadius: '4px', whiteSpace: 'pre-wrap' }}>
                    {ocrText}
                  </pre>
                </div>
              )}

              {words.length > 0 && (
                <div style={{ marginTop: '20px' }}>
                  <h3>Words ({words.length})</h3>
                  <label>
                    <input type="checkbox" checked={showBoxes} onChange={(e) => setShowBoxes(e.target.checked)} /> Show word
                    boxes on image
                  </label>
                  <table style={{ margin: '10px auto', borderCollapse: 'collapse', fontFamily: 'monospace' }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left', padding: '2px 8px' }}>Text</th>
                        <th style={{ textAlign: 'right', padding: '2px 8px' }}>Conf</th>
                        <th style={{ textAlign: 'left', padding: '2px 8px' }}>Box (x0,y0 → x1,y1)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {words.map((w, i) => (
                        <tr key={i}>
                          <td style={{ textAlign: 'left', padding: '2px 8px' }}>{w.text}</td>
                          <td style={{ textAlign: 'right', padding: '2px 8px', color: confidenceColor(w.confidence) }}>
                            {Math.round(w.confidence)}
                          </td>
                          <td style={{ textAlign: 'left', padding: '2px 8px' }}>
                            {w.bbox.x0},{w.bbox.y0} → {w.bbox.x1},{w.bbox.y1}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </details>
          )}
        </div>
      )}

      {snapshots.length > 0 && (
        <div style={{ marginTop: 32 }}>
          <Dashboard snapshots={snapshots} />
        </div>
      )}

      <section aria-label="Saved snapshots" style={{ marginTop: 40 }}>
        <h2>Saved snapshots</h2>
        {editing && (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
            <section aria-label="Edit snapshot">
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
        onDataChanged={async () => {
          setEditingId(null)
          await reloadSnapshots()
        }}
      />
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
