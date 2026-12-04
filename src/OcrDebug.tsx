import type { OcrResult } from './ocr'
import { confidenceColor } from './ScreenshotPreview'

interface Props {
  result: OcrResult
  showBoxes: boolean
  onShowBoxesChange: (show: boolean) => void
}

/** Collapsed raw OCR output: text, word table, and the box-overlay toggle */
export function OcrDebug({ result, showBoxes, onShowBoxesChange }: Props) {
  const { text, words } = result
  return (
    <details style={{ marginTop: '20px' }}>
      <summary>Debug: raw OCR output</summary>
      <div style={{ marginTop: '20px' }}>
        <h3>OCR Output</h3>
        <pre style={{ backgroundColor: '#f5f5f5', padding: '10px', borderRadius: '4px', whiteSpace: 'pre-wrap', textAlign: 'left' }}>
          {text}
        </pre>
      </div>
      <div style={{ marginTop: '20px' }}>
        <h3>Words ({words.length})</h3>
        <label>
          <input type="checkbox" checked={showBoxes} onChange={(e) => onShowBoxesChange(e.target.checked)} /> Show word boxes on
          image
        </label>
        <div style={{ overflowX: 'auto' }}>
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
      </div>
    </details>
  )
}
