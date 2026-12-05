// Runs the app's OCR pipeline on a screenshot. One Tesseract worker is created on first use and reused,
// so a batch of screenshots doesn't pay the start-up cost (loading the engine + language data) each time.
import { createWorker, PSM, type Worker } from 'tesseract.js'
import { flattenWords, loadImageData, toCanvas, type OcrWord } from './ocrUtils'
import { prepareForOcr } from './preprocess'

export interface OcrResult {
  text: string
  words: OcrWord[]
  /** Size of the preprocessed image; word boxes are in these pixel coordinates */
  size: { w: number; h: number }
}

let worker: Promise<Worker> | null = null

/**
 * Tesseract's worker, WASM core and language data are served by the app itself (copied into public/tesseract/ by
 * scripts/copy-tesseract-assets.mjs) instead of the jsDelivr CDN: no third-party requests, and it works under the
 * GitHub Pages base path. Absolute URLs, so they resolve the same from the worker's own location.
 * workerBlobURL: false starts the worker from its real URL instead of a blob wrapper, so it is inside the service
 * worker's scope and its downloads (WASM core, language data) are cached for offline use (sw/sw.js).
 */
const asset = (p: string) => new URL(`${import.meta.env.BASE_URL}tesseract/${p}`, window.location.href).href

const getWorker = () =>
  (worker ??= (async () => {
    const w = await createWorker('eng', 1, {
      workerPath: asset('worker.min.js'),
      workerBlobURL: false,
      corePath: asset('core'),
      langPath: asset('lang'),
    })
    // Sparse-text mode finds scattered labels/values (incl. the big level number) far better
    // than the default page layout analysis; see scripts/compare-preprocessing.ts
    await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    return w
  })().catch((err) => {
    worker = null // let the next screenshot retry
    throw err
  }))

/** Downscale + darkest-channel grayscale, then OCR with word boxes */
export const recognizeScreenshot = async (dataUrl: string): Promise<OcrResult> => {
  const prepared = prepareForOcr(await loadImageData(dataUrl))
  const w = await getWorker()
  // blocks: true is needed in tesseract.js v6+ to get per-word bounding boxes
  const { data } = await w.recognize(toCanvas(prepared), {}, { text: true, blocks: true })
  return { text: data.text, words: flattenWords(data.blocks), size: { w: prepared.width, h: prepared.height } }
}
