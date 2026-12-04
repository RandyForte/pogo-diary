// Pull the Total Activity values out of OCR words by finding each label and reading the value to its right.
import type { OcrWord } from './ocrUtils'
import { parseNumber, parseDistance, parseDate, type DateOrder } from './parse'

export interface ExtractedFields {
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

const FIELDS: { [K in keyof ExtractedFields]: FieldSpec<NonNullable<ExtractedFields[K]>> } = {
  distanceKm: { keywords: ['distance', 'walked'], parse: (t) => parseDistance(t) },
  pokemonCaught: { keywords: ['pokemon', 'caught'], parse: (t) => parseNumber(t) },
  pokestopsVisited: { keywords: ['pokestops', 'visited'], parse: (t) => parseNumber(t) },
  totalXp: { keywords: ['total', 'xp'], parse: (t) => parseNumber(t) },
  startDate: { keywords: ['start', 'date'], parse: (t, o) => parseDate(t, o.dateOrder) },
}

const centerY = (w: OcrWord) => (w.bbox.y0 + w.bbox.y1) / 2
const height = (w: OcrWord) => w.bbox.y1 - w.bbox.y0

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

/** Extract the Total Activity values from OCR words. Missing / unreadable fields are null. */
export const extractFields = (words: OcrWord[], opts: ExtractOptions = {}): ExtractedFields => {
  const out = {} as Record<keyof ExtractedFields, unknown>
  for (const [key, spec] of Object.entries(FIELDS) as [keyof ExtractedFields, FieldSpec<unknown>][]) {
    const label = findLabel(words, spec.keywords)
    out[key] = label ? readValue(words, label, (t) => spec.parse(t, opts)) : null
  }
  return out as unknown as ExtractedFields
}
