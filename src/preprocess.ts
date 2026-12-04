// Image preprocessing for OCR. Pure functions on RGBA pixel buffers, so the same code runs on
// a browser canvas (ctx.getImageData / putImageData) and in Node scripts/tests.

/** Structurally compatible with the DOM's ImageData */
export interface RgbaImage {
  data: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
}

const blank = (width: number, height: number): RgbaImage => ({
  data: new Uint8ClampedArray(width * height * 4),
  width,
  height,
})

/** Map each pixel to a gray level 0–255 (alpha forced opaque). */
const mapGray = (img: RgbaImage, f: (r: number, g: number, b: number) => number): RgbaImage => {
  const out = blank(img.width, img.height)
  const s = img.data
  const d = out.data
  for (let i = 0; i < s.length; i += 4) {
    const v = f(s[i], s[i + 1], s[i + 2])
    d[i] = d[i + 1] = d[i + 2] = v
    d[i + 3] = 255
  }
  return out
}

/** Standard luminance grayscale (Rec. 601). */
export const grayscale = (img: RgbaImage): RgbaImage =>
  mapGray(img, (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b)

/**
 * Gray = darkest of R/G/B. Light pastel backgrounds stay light while any saturated colour
 * (red, yellow, teal text) becomes dark, which luminance grayscale doesn't do for e.g. yellow on cream.
 */
export const minChannel = (img: RgbaImage): RgbaImage => mapGray(img, (r, g, b) => Math.min(r, g, b))

/** Otsu's method: the global threshold that best separates a grayscale image's histogram into two classes. */
export const otsuLevel = (gray: RgbaImage): number => {
  const hist = new Array<number>(256).fill(0)
  for (let i = 0; i < gray.data.length; i += 4) hist[gray.data[i]]++
  const total = gray.width * gray.height
  let sumAll = 0
  for (let t = 0; t < 256; t++) sumAll += t * hist[t]
  let wB = 0
  let sumB = 0
  let best = 0
  let bestVar = -1
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break
    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sumAll - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > bestVar) {
      bestVar = between
      best = t
    }
  }
  return best
}

/** Binarize a grayscale image: <= level → black, else white. Defaults to Otsu's level. */
export const threshold = (gray: RgbaImage, level = otsuLevel(gray)): RgbaImage =>
  mapGray(gray, (v) => (v <= level ? 0 : 255))

/**
 * Local (adaptive) threshold: a pixel is black if it is `offset` darker than the mean of the
 * (2·radius+1)² window around it. Copes with gradients / busy backgrounds that defeat one global level.
 */
export const adaptiveThreshold = (gray: RgbaImage, radius = 25, offset = 15): RgbaImage => {
  const { width: w, height: h } = gray
  // Integral image of gray values, (w+1)×(h+1)
  const integral = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += gray.data[(y * w + x) * 4]
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row
    }
  }
  const out = blank(w, h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(h, y + radius + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(w, x + radius + 1)
      const sum =
        integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0]
      const mean = sum / ((x1 - x0) * (y1 - y0))
      const i = (y * w + x) * 4
      const v = gray.data[i] < mean - offset ? 0 : 255
      out.data[i] = out.data[i + 1] = out.data[i + 2] = v
      out.data[i + 3] = 255
    }
  }
  return out
}

/** Resize by `factor` with bilinear sampling. */
export const scale = (img: RgbaImage, factor: number): RgbaImage => {
  const w = Math.max(1, Math.round(img.width * factor))
  const h = Math.max(1, Math.round(img.height * factor))
  const out = blank(w, h)
  const s = img.data
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.max(0, (y + 0.5) / factor - 0.5))
    const y0 = Math.floor(sy)
    const y1 = Math.min(img.height - 1, y0 + 1)
    const fy = sy - y0
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.max(0, (x + 0.5) / factor - 0.5))
      const x0 = Math.floor(sx)
      const x1 = Math.min(img.width - 1, x0 + 1)
      const fx = sx - x0
      const o = (y * w + x) * 4
      for (let c = 0; c < 4; c++) {
        const a = s[(y0 * img.width + x0) * 4 + c]
        const b = s[(y0 * img.width + x1) * 4 + c]
        const cc = s[(y1 * img.width + x0) * 4 + c]
        const d = s[(y1 * img.width + x1) * 4 + c]
        out.data[o + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy
      }
    }
  }
  return out
}

/** Downscale so the image is at most `maxWidth` px wide (never upscales). */
export const fitWidth = (img: RgbaImage, maxWidth: number): RgbaImage =>
  img.width > maxWidth ? scale(img, maxWidth / img.width) : img

/** Width the OCR input is scaled down to. Text stays legible and OCR runs ~2× faster than at full phone resolution. */
export const OCR_MAX_WIDTH = 640

/**
 * The pipeline the app uses, chosen with scripts/compare-preprocessing.ts (2026-12-04, 5 fixtures):
 * fit to 640px wide → darkest-channel grayscale, with Tesseract in sparse-text mode found 35/35 values,
 * vs 32/35 for the raw image in auto mode (the large coloured level number was the miss).
 */
export const prepareForOcr = (img: RgbaImage): RgbaImage => minChannel(fitWidth(img, OCR_MAX_WIDTH))
