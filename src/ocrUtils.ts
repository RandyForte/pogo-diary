// OCR utility functions for PoGo Diary
import type { Block } from 'tesseract.js'
import type { RgbaImage } from './preprocess'

export interface OcrWord {
  text: string
  /** 0–100, as reported by Tesseract */
  confidence: number
  /** Pixel coordinates in the original image */
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

/**
 * Flatten Tesseract's block → paragraph → line → word tree into a plain word list,
 * in reading order. Requires recognize(..., { blocks: true }).
 */
export const flattenWords = (blocks: Block[] | null): OcrWord[] =>
  (blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((para) =>
      para.lines.flatMap((line) =>
        line.words.map(({ text, confidence, bbox }) => ({
          text,
          confidence,
          bbox: { x0: bbox.x0, y0: bbox.y0, x1: bbox.x1, y1: bbox.y1 },
        })),
      ),
    ),
  )

/** Browser only: decode an image URL (e.g. a data: URL from FileReader) into RGBA pixels. */
export const loadImageData = (src: string): Promise<ImageData> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('Canvas 2D context unavailable'))
      ctx.drawImage(img, 0, 0)
      resolve(ctx.getImageData(0, 0, canvas.width, canvas.height))
    }
    img.onerror = () => reject(new Error('Could not decode image'))
    img.src = src
  })

/** Browser only: put RGBA pixels on a new canvas (Tesseract.js accepts a canvas as input). */
export const toCanvas = (img: RgbaImage): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  canvas.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0)
  return canvas
}
