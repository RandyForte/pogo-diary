// Draws the year in review card (11.2) on a canvas: fixed 1080 × 1350 (4:5, fits phone share sheets and feeds).
// Layout only; every word and number comes from yearCardView. Light mode, chart colours from the dataviz palette:
// one series (monthly XP) in the series blue, all text in text inks, one direct label (the best month).
import type { YearCardView } from '../yearCard'
import { CHART } from './theme'

export const CARD_WIDTH = 1080
export const CARD_HEIGHT = 1350
const PAD = 72
const INNER = CARD_WIDTH - 2 * PAD
const FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

type Ctx = CanvasRenderingContext2D

const font = (ctx: Ctx, px: number, weight = 400) => {
  ctx.font = `${weight} ${px}px ${FAMILY}`
}

/** Largest size ≤ px (down to min) at which text fits in width */
const fitFont = (ctx: Ctx, text: string, width: number, px: number, weight = 400, min = 20) => {
  let size = px
  font(ctx, size, weight)
  while (size > min && ctx.measureText(text).width > width) font(ctx, --size, weight)
  return size
}

/** Split text into lines no wider than width (at the current font); at most maxLines, the last one ellipsised */
export const wrap = (ctx: Pick<Ctx, 'measureText'>, text: string, width: number, maxLines = 2): string[] => {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width <= width || !line) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let last = kept[maxLines - 1]
  while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1)
  kept[maxLines - 1] = `${last.trimEnd()}…`
  return kept
}

const text = (ctx: Ctx, s: string, x: number, y: number, color: string = CHART.textPrimary) => {
  ctx.fillStyle = color
  ctx.fillText(s, x, y)
}

/** Lines from the top baseline y, returns the baseline after the last line */
const lines = (ctx: Ctx, list: string[], x: number, y: number, lineHeight: number, color: string) => {
  list.forEach((l, i) => text(ctx, l, x, y + i * lineHeight, color))
  return y + list.length * lineHeight
}

/** Column with a rounded top (data end) and a square base on the baseline */
const column = (ctx: Ctx, x: number, top: number, w: number, base: number, r: number) => {
  const h = base - top
  const rr = Math.min(r, h, w / 2)
  ctx.beginPath()
  ctx.moveTo(x, base)
  ctx.lineTo(x, top + rr)
  ctx.arcTo(x, top, x + rr, top, rr)
  ctx.lineTo(x + w - rr, top)
  ctx.arcTo(x + w, top, x + w, top + rr, rr)
  ctx.lineTo(x + w, base)
  ctx.closePath()
  ctx.fill()
}

export const drawYearCard = (ctx: Ctx, v: YearCardView) => {
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = CHART.surface
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  // Header
  fitFont(ctx, v.trainerName, INNER, 72, 700, 36)
  text(ctx, v.trainerName, PAD, 136)
  font(ctx, 44)
  text(ctx, v.title, PAD, 196)
  fitFont(ctx, v.range, INNER, 28, 400, 20)
  text(ctx, v.range, PAD, 244, CHART.textSecondary)
  ctx.fillStyle = CHART.grid
  ctx.fillRect(PAD, 280, INNER, 2)

  // Stats, 2 × 2
  const gap = 48
  const cellW = (INNER - gap) / 2
  v.stats.forEach((s, i) => {
    const x = PAD + (i % 2) * (cellW + gap)
    const top = 300 + Math.floor(i / 2) * 250
    font(ctx, 28)
    text(ctx, s.label, x, top + 40, CHART.textSecondary)
    fitFont(ctx, s.value, cellW, 64, 700, 32)
    text(ctx, s.value, x, top + 112)
    font(ctx, 26)
    let y = lines(ctx, wrap(ctx, s.rate, cellW), x, top + 152, 34, CHART.textSecondary)
    if (s.bestMonth) lines(ctx, wrap(ctx, s.bestMonth, cellW, 1), x, y, 34, CHART.textSecondary)
  })

  // Levels
  ctx.fillStyle = CHART.grid
  ctx.fillRect(PAD, 810, INNER, 2)
  font(ctx, 44, 700)
  text(ctx, v.levels, PAD, 872)
  font(ctx, 26)
  lines(ctx, wrap(ctx, v.levelDetail, INNER), PAD, 912, 34, CHART.textSecondary)

  // Monthly XP per day: 12 columns, one direct label on the best month
  font(ctx, 28, 600)
  text(ctx, 'XP per day, by month', PAD, 990)
  const plotTop = 1040
  const base = 1170
  const max = Math.max(0, ...v.bars.map((b) => b.value ?? 0))
  const slot = INNER / 12
  const barW = 40
  v.bars.forEach((b, i) => {
    const cx = PAD + slot * i + slot / 2
    if (b.value !== null && max > 0) {
      const top = base - ((base - plotTop) * b.value) / max
      ctx.fillStyle = b.partial ? CHART.seriesPale : CHART.series
      if (base - top >= 1) column(ctx, cx - barW / 2, top, barW, base, 8)
      if (b.valueLabel) {
        font(ctx, 24, 600)
        ctx.textAlign = 'center'
        text(ctx, b.valueLabel, cx, top - 12)
        ctx.textAlign = 'left'
      }
    }
    font(ctx, 24)
    ctx.textAlign = 'center'
    text(ctx, b.label, cx, base + 36, b.value === null ? CHART.axis : CHART.textSecondary)
    ctx.textAlign = 'left'
  })
  ctx.fillStyle = CHART.axis
  ctx.fillRect(PAD, base, INNER, 2)

  // Notes
  font(ctx, 22)
  lines(ctx, wrap(ctx, v.note, INNER), PAD, 1250, 30, CHART.textSecondary)
  const footer = 'PoGo Diary · unofficial fan tool, not affiliated with Niantic, Scopely, Nintendo or The Pokémon Company'
  fitFont(ctx, footer, INNER, 20, 400, 14)
  text(ctx, footer, PAD, 1322, CHART.textSecondary)
  ctx.restore()
}
