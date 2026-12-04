// OCR utility functions for PoGo Diary
import type { Block } from 'tesseract.js'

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

/**
 * Function to process image with different preprocessing techniques
 */
export const preprocessImage = (imageData: ImageData, _technique: string): ImageData => {
  // This would implement different preprocessing techniques like:
  // - Grayscale conversion
  // - Thresholding
  // - Scaling
  // - Noise reduction

  // For now, return the original image data
  return imageData;
};
