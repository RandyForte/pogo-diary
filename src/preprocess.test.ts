import { describe, it, expect } from 'vitest'
import {
  type RgbaImage,
  grayscale,
  minChannel,
  otsuLevel,
  threshold,
  adaptiveThreshold,
  scale,
  fitWidth,
  prepareForOcr,
  OCR_MAX_WIDTH,
} from './preprocess'

/** Build an image from [r,g,b] pixels, row-major */
const img = (width: number, height: number, pixels: [number, number, number][]): RgbaImage => ({
  data: new Uint8ClampedArray(pixels.flatMap(([r, g, b]) => [r, g, b, 255])),
  width,
  height,
})
const grays = (i: RgbaImage) => Array.from({ length: i.width * i.height }, (_, k) => i.data[k * 4])
const solid = (w: number, h: number, rgb: [number, number, number]) => img(w, h, Array(w * h).fill(rgb))

describe('grayscale / minChannel', () => {
  it('grayscale uses luminance; R=G=B and alpha opaque', () => {
    const out = grayscale(img(2, 1, [[255, 255, 255], [255, 0, 0]]))
    expect(Array.from(out.data)).toEqual([255, 255, 255, 255, 76, 76, 76, 255])
  })

  it('minChannel makes yellow-on-cream contrast much stronger than luminance does', () => {
    const yellow: [number, number, number] = [245, 180, 40]
    const cream: [number, number, number] = [255, 250, 230]
    const pair = img(2, 1, [yellow, cream])
    const [ly, lc] = grays(grayscale(pair))
    const [my, mc] = grays(minChannel(pair))
    expect(mc - my).toBeGreaterThan(2 * (lc - ly))
    expect(grays(minChannel(pair))).toEqual([40, 230])
  })
})

describe('otsuLevel / threshold', () => {
  it('finds a level between two clusters and binarizes', () => {
    const g = img(4, 1, [[20, 20, 20], [30, 30, 30], [200, 200, 200], [210, 210, 210]])
    const level = otsuLevel(g)
    expect(level).toBeGreaterThanOrEqual(30)
    expect(level).toBeLessThan(200)
    expect(grays(threshold(g))).toEqual([0, 0, 255, 255])
  })

  it('respects an explicit level', () => {
    expect(grays(threshold(img(2, 1, [[100, 100, 100], [150, 150, 150]]), 120))).toEqual([0, 255])
  })
})

describe('adaptiveThreshold', () => {
  it('picks out a dark dot on a bright background', () => {
    const pixels: [number, number, number][] = Array(9).fill([200, 200, 200])
    pixels[4] = [100, 100, 100]
    expect(grays(adaptiveThreshold(img(3, 3, pixels), 1, 10))).toEqual([255, 255, 255, 255, 0, 255, 255, 255, 255])
  })
})

describe('scale / fitWidth', () => {
  it('scale resizes and keeps a solid colour unchanged', () => {
    const out = scale(solid(10, 6, [12, 34, 56]), 0.5)
    expect([out.width, out.height]).toEqual([5, 3])
    expect(Array.from(out.data.slice(0, 4))).toEqual([12, 34, 56, 255])
  })

  it('fitWidth downscales wide images, keeping aspect ratio, and never upscales', () => {
    const big = fitWidth(solid(1280, 2770, [0, 0, 0]), 640)
    expect([big.width, big.height]).toEqual([640, 1385])
    const small = solid(300, 600, [0, 0, 0])
    expect(fitWidth(small, 640)).toBe(small)
  })
})

describe('prepareForOcr', () => {
  it('fits to OCR_MAX_WIDTH and outputs grayscale', () => {
    const out = prepareForOcr(solid(1290, 2796, [245, 180, 40]))
    expect(out.width).toBe(OCR_MAX_WIDTH)
    expect(Array.from(out.data.slice(0, 4))).toEqual([40, 40, 40, 255])
  })
})
