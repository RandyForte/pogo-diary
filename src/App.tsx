import React, { useState, useRef, useMemo } from 'react'
import { createWorker, PSM } from 'tesseract.js'
import { flattenWords, loadImageData, toCanvas, type OcrWord } from './ocrUtils'
import { prepareForOcr } from './preprocess'
import { extractFields } from './extract'
import { ParsedFields } from './ParsedFields'

/** Box colour by Tesseract confidence (0–100) */
const confidenceColor = (c: number) => (c >= 80 ? '#2e7d32' : c >= 60 ? '#ef6c00' : '#c62828')

function App() {
  const [selectedImage, setSelectedImage] = useState<string | null>(null)
  /** Size of the preprocessed image OCR ran on; word boxes are in these pixel coordinates */
  const [ocrSize, setOcrSize] = useState<{ w: number; h: number } | null>(null)
  const [ocrText, setOcrText] = useState<string>('')
  const [words, setWords] = useState<OcrWord[]>([])
  const [showBoxes, setShowBoxes] = useState<boolean>(false)
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fields = useMemo(() => (words.length > 0 ? extractFields(words) : null), [words])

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
      }
      reader.readAsDataURL(file)
    }
  }

  const handleButtonClick = () => {
    fileInputRef.current?.click()
  }

  const processOCR = async () => {
    if (!selectedImage) return;

    setIsProcessing(true);
    setError(null);

    try {
      // Create a worker for Tesseract.js
      const worker = await createWorker('eng', 1, {
        logger: (m) => console.log(m)
      });

      // Sparse-text mode finds scattered labels/values (incl. the big level number) far better
      // than the default page layout analysis; see scripts/compare-preprocessing.ts
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });

      // Downscale + darkest-channel grayscale before OCR
      const prepared = prepareForOcr(await loadImageData(selectedImage));

      // Process the image with OCR
      // blocks: true is needed in tesseract.js v6+ to get per-word bounding boxes
      const result = await worker.recognize(toCanvas(prepared), {}, { text: true, blocks: true });

      // Set the OCR text and words to display
      setOcrSize({ w: prepared.width, h: prepared.height });
      setOcrText(result.data.text);
      setWords(flattenWords(result.data.blocks));

      // Clean up the worker
      await worker.terminate();
    } catch (err) {
      console.error('OCR processing error:', err);
      setError('Failed to process image with OCR. Please try another image.');
      setOcrText('');
      setWords([]);
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div className="app">
      <h1>PoGo Diary</h1>
      <p>Local-only web app for tracking Pokémon GO stats</p>

      <div>
        <button onClick={handleButtonClick}>Select Pokémon GO Screenshot</button>
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept="image/*"
          style={{ display: 'none' }}
        />
      </div>

      {selectedImage && (
        <div>
          <h2>Selected Screenshot</h2>
          <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
            <img
              src={selectedImage}
              alt="Selected Pokémon GO screenshot"
              style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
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

          <div style={{ marginTop: '20px' }}>
            <button onClick={processOCR} disabled={isProcessing}>
              {isProcessing ? 'Processing OCR...' : 'Run OCR'}
            </button>

            {error && (
              <div style={{
                marginTop: '10px',
                color: 'red',
                padding: '10px',
                backgroundColor: '#ffe6e6',
                borderRadius: '4px'
              }}>
                {error}
              </div>
            )}

            {fields && (
              <div style={{ marginTop: '20px' }}>
                <h3>Parsed stats</h3>
                <ParsedFields fields={fields} />
              </div>
            )}

            {(ocrText || words.length > 0) && (
              <details style={{ marginTop: '20px' }}>
                <summary>Debug: raw OCR output</summary>
                {ocrText && (
                  <div style={{ marginTop: '20px' }}>
                    <h3>OCR Output</h3>
                    <pre style={{
                      backgroundColor: '#f5f5f5',
                      padding: '10px',
                      borderRadius: '4px',
                      whiteSpace: 'pre-wrap'
                    }}>
                      {ocrText}
                    </pre>
                  </div>
                )}

                {words.length > 0 && (
                  <div style={{ marginTop: '20px' }}>
                    <h3>Words ({words.length})</h3>
                    <label>
                      <input
                        type="checkbox"
                        checked={showBoxes}
                        onChange={(e) => setShowBoxes(e.target.checked)}
                      />{' '}
                      Show word boxes on image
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
        </div>
      )}
    </div>
  )
}

export default App