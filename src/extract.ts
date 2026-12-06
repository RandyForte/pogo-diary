// Pull the Total Activity values out of OCR words by finding each label and reading the value to its right.
import type { OcrWord } from './ocrUtils'
import { parseNumber, parseDistance, parseDate, type DateOrder } from './parse'

export interface ExtractedFields {
  /** Hidden when the profile is scrolled or covered by a banner */
  trainerName: string | null
  level: number | null
  /** XP progress within the current level; the game doesn't show it from level 50 */
  levelXp: { current: number; required: number } | null
  distanceKm: number | null
  pokemonCaught: number | null
  pokestopsVisited: number | null
  totalXp: number | null
  /** ISO YYYY-MM-DD */
  startDate: string | null
}

export interface ExtractOptions {
  /** Date order from settings; 'auto' guesses (see parseDate) */
  dateOrder?: DateOrder | 'auto'
}

/** Lowercase, strip accents and anything that isn't a letter or digit: "PokéStops" → "pokestops", "XP:" → "xp" */
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** Levenshtein edit distance */
export const editDistance = (a: string, b: string): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/** Does an OCR'd word match a label keyword, allowing ~1 typo per 4 letters? */
export const fuzzyMatch = (word: string, keyword: string) => {
  const w = normalize(word)
  if (!w) return false
  return editDistance(w, keyword) <= Math.floor(keyword.length / 4)
}

interface FieldSpec<T> {
  keywords: string[]
  parse: (text: string, opts: ExtractOptions) => T | null
}

type StatKey = 'distanceKm' | 'pokemonCaught' | 'pokestopsVisited' | 'totalXp' | 'startDate'

const FIELDS: { [K in StatKey]: FieldSpec<NonNullable<ExtractedFields[K]>> } = {
  distanceKm: { keywords: ['distance', 'walked'], parse: (t) => parseDistance(t) },
  pokemonCaught: { keywords: ['pokemon', 'caught'], parse: (t) => parseNumber(t) },
  pokestopsVisited: { keywords: ['pokestops', 'visited'], parse: (t) => parseNumber(t) },
  totalXp: { keywords: ['total', 'xp'], parse: (t) => parseNumber(t) },
  startDate: { keywords: ['start', 'date'], parse: (t, o) => parseDate(t, o.dateOrder) },
}

const centerY = (w: OcrWord) => (w.bbox.y0 + w.bbox.y1) / 2
const height = (w: OcrWord) => w.bbox.y1 - w.bbox.y0
const overlapsX = (a: OcrWord, b: OcrWord) => a.bbox.x0 < b.bbox.x1 && b.bbox.x0 < a.bbox.x1

/** Words on the same text row as `anchor` (vertical centres within ~half a line height) */
const sameRow = (words: OcrWord[], anchor: OcrWord) =>
  words.filter((w) => Math.abs(centerY(w) - centerY(anchor)) <= 0.6 * Math.max(height(w), height(anchor)))

/**
 * Find the label for `spec`: the row with the most keyword matches (ties → topmost row, since the
 * Total Activity block sits above e.g. "You walked 32.3 km this week!"). Returns the label's matched words.
 */
const findLabel = (words: OcrWord[], keywords: string[]): OcrWord[] | null => {
  let best: OcrWord[] | null = null
  for (const w of words) {
    if (!keywords.some((k) => fuzzyMatch(w.text, k))) continue
    const row = sameRow(words, w)
    const matched = keywords
      .map((k) => row.find((r) => fuzzyMatch(r.text, k)))
      .filter((r): r is OcrWord => !!r)
    if (
      !best ||
      matched.length > best.length ||
      (matched.length === best.length && centerY(matched[0]) < centerY(best[0]))
    )
      best = matched
  }
  return best
}

/**
 * Read the value right of the label: try runs of words, nearest start first and longest run first
 * (so "1,505.5 km" and "26 637" stay whole), skipping junk like the "(x)" of an overlapping button.
 */
const readValue = <T,>(words: OcrWord[], label: OcrWord[], parse: (t: string) => T | null): T | null => {
  const labelRight = Math.max(...label.map((w) => w.bbox.x1))
  const anchor = label[label.length - 1]
  const right = sameRow(words, anchor)
    .filter((w) => w.bbox.x0 >= labelRight)
    .sort((a, b) => a.bbox.x0 - b.bbox.x0)
  for (let i = 0; i < right.length; i++) {
    for (let n = Math.min(3, right.length - i); n >= 1; n--) {
      const value = parse(right.slice(i, i + n).map((w) => w.text).join(' '))
      if (value !== null) return value
    }
  }
  return null
}

export const MAX_LEVEL = 80

/**
 * The level is the big number directly above the "LEVEL" caption. Requiring that number skips other uses of the
 * word, like "Unlock these rewards and more at level 66!". Returns the caption word too, for reading the XP bar.
 */
const findLevel = (words: OcrWord[]): { level: number; caption: OcrWord } | null => {
  let best: { level: number; caption: OcrWord; gap: number } | null = null
  for (const caption of words.filter((w) => fuzzyMatch(w.text, 'level'))) {
    for (const w of words) {
      if (!/^\d{1,2}$/.test(w.text) || !overlapsX(w, caption)) continue
      const gap = caption.bbox.y0 - w.bbox.y1
      if (gap < -0.3 * height(caption) || gap > 3 * height(caption)) continue
      const level = Number(w.text)
      if (level < 1 || level > MAX_LEVEL) continue
      if (!best || gap < best.gap) best = { level, caption, gap }
    }
  }
  return best && { level: best.level, caption: best.caption }
}

/** XP bar text right of the LEVEL caption: "396,269/ 5,250,000" (the "0/4" further right is a different counter). */
const readLevelXp = (words: OcrWord[], caption: OcrWord): ExtractedFields['levelXp'] => {
  const text = sameRow(words, caption)
    .filter((w) => w.bbox.x0 >= caption.bbox.x1)
    .sort((a, b) => a.bbox.x0 - b.bbox.x0)
    .map((w) => w.text)
    .join(' ')
  for (const m of text.matchAll(/([\d.,\s]+?)\s*\/\s*([\d.,]+)/g)) {
    const current = parseNumber(m[1])
    const required = parseNumber(m[2])
    // Level-up requirements are at least 1,000 XP; tiny pairs are other counters
    if (current !== null && required !== null && required >= 1000) return { current, required }
  }
  return null
}

/** Trainer names are 3–15 letters/digits */
const NAME_RE = /^[A-Za-z0-9]{3,15}$/

/**
 * The trainer name is the line directly above "& <buddy>", starting at the same left edge. When the profile is
 * scrolled, the line above "&" is the ME/FRIENDS tab bar instead, which doesn't line up, so we return null.
 */
const findTrainerName = (words: OcrWord[]): string | null => {
  for (const amp of words.filter((w) => w.text.startsWith('&'))) {
    const candidates = words.filter((w) => {
      // Tolerance from the smaller box, so one oversized junk box (e.g. an icon read as "&") can't widen it
      const tol = Math.min(height(amp), height(w))
      return (
        w !== amp &&
        Math.abs(w.bbox.x0 - amp.bbox.x0) <= tol &&
        w.bbox.y1 <= amp.bbox.y0 + 0.3 * tol &&
        amp.bbox.y0 - w.bbox.y1 <= tol
      )
    })
    const name = candidates
      .map((w) => w.text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''))
      .find((t) => NAME_RE.test(t))
    if (name) return name
  }
  return null
}

/** Extract the profile values from OCR words. Missing / unreadable fields are null. */
export const extractFields = (words: OcrWord[], opts: ExtractOptions = {}): ExtractedFields => {
  const stats = {} as Record<StatKey, unknown>
  for (const [key, spec] of Object.entries(FIELDS) as [StatKey, FieldSpec<unknown>][]) {
    const label = findLabel(words, spec.keywords)
    stats[key] = label ? readValue(words, label, (t) => spec.parse(t, opts)) : null
  }
  const level = findLevel(words)
  // Number scrolled off the top but the "LEVEL" caption and the XP bar still showing: read the bar anyway
  const caption = level?.caption ?? words.find((w) => w.text === 'LEVEL')
  return {
    trainerName: findTrainerName(words),
    level: level?.level ?? null,
    levelXp: caption ? readLevelXp(words, caption) : null,
    ...(stats as Pick<ExtractedFields, StatKey>),
  }
}
