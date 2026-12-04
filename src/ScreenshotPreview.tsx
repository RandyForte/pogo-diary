import type { OcrWord } from './ocrUtils'

/** Box colour by Tesseract confidence (0–100) */
export const confidenceColor = (c: number) => (c >= 80 ? '#2e7d32' : c >= 60 ? '#ef6c00' : '#c62828')

interface Props {
  src: string
  /** Word boxes to overlay (debug); in `ocrSize` pixel coordinates */
  words?: OcrWord[]
  ocrSize?: { w: number; h: number }
}

/** The screenshot, optionally with OCR word boxes drawn over it */
export function ScreenshotPreview({ src, words, ocrSize }: Props) {
  return (
    <div style={{ position: 'relative', width: 'min(100%, 360px)' }}>
      <img src={src} alt="Selected Pokémon GO screenshot" style={{ display: 'block', width: '100%', height: 'auto' }} />
      {words && ocrSize && words.length > 0 && (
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
  )
}
