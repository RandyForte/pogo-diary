// Parsers for the values shown on the Pokémon GO profile screen. Pure; return null when the
// text isn't a valid value rather than guessing.

/** Thousands separators seen across locales: comma (en), dot (de/es/…), space / narrow no-break space (fr), apostrophe (ch) */
const SEP = `[.,\\s\\u00a0\\u202f'’]`
/** 1,234,567 / 1.234.567 / 1 234 567 / 1234567 */
const GROUPED_INT = `(?:\\d{1,3}(?:${SEP}\\d{3})+|\\d+)`

const INT_RE = new RegExp(`^${GROUPED_INT}$`)
const DIST_RE = new RegExp(`^(${GROUPED_INT})(?:[.,](\\d{1,2}))?\\s*(km|mi)?\\.?$`, 'i')

const digitsOnly = (s: string) => s.replace(/\D/g, '')

/**
 * Whole-number count such as "1,234,567" or "288.868" (any thousands separator).
 * Counts on the profile screen never have decimals, so a dot/comma between digit groups of 3 is always a thousands separator.
 */
export const parseNumber = (text: string): number | null => {
  const s = text.trim()
  if (!INT_RE.test(s)) return null
  return Number(digitsOnly(s))
}

export const KM_PER_MILE = 1.609344

export type DistanceUnit = 'km' | 'mi'

/** Stored km → display unit */
export const fromKm = (km: number, unit: DistanceUnit) => (unit === 'mi' ? km / KM_PER_MILE : km)

/**
 * Distance such as "1,505.5 km", "9.732,6 km" or "12 mi", returned in km.
 * A final '.' or ',' followed by 1–2 digits is the decimal mark; 3 digits after it means thousands.
 * No unit in the text → `defaultUnit`.
 */
export const parseDistance = (text: string, defaultUnit: DistanceUnit = 'km'): number | null => {
  const m = text.trim().match(DIST_RE)
  if (!m) return null
  const [, whole, frac, unit] = m
  const value = Number(`${digitsOnly(whole)}${frac ? `.${frac}` : ''}`)
  return (unit?.toLowerCase() ?? defaultUnit) === 'mi' ? value * KM_PER_MILE : value
}

export type DateOrder = 'MDY' | 'DMY' | 'YMD'

const pad = (n: number) => String(n).padStart(2, '0')

const isValidDate = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1) return false
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d <= daysInMonth
}

/**
 * Date such as "8/7/2026", "16-7-2016" or "2016/07/14", returned as ISO "YYYY-MM-DD".
 *
 * With `order` given, only that order is accepted. Without it ('auto'):
 * - a 4-digit first part → year first (Y/M/D);
 * - else a part > 12 decides between M/D/Y and D/M/Y;
 * - else (ambiguous, e.g. "7/6/2016") the separator decides: '/' → M/D/Y (US), '-' or '.' → D/M/Y.
 */
export const parseDate = (text: string, order: DateOrder | 'auto' = 'auto'): string | null => {
  const m = text.trim().match(/^(\d{1,4})\s*([/.-])\s*(\d{1,2})\s*\2\s*(\d{1,4})\.?$/)
  if (!m) return null
  const [, a, sep, b, c] = m
  const [na, nb, nc] = [a, b, c].map(Number)

  let resolved: DateOrder
  if (order !== 'auto') resolved = order
  else if (a.length === 4) resolved = 'YMD'
  else if (na > 12) resolved = 'DMY'
  else if (nb > 12) resolved = 'MDY'
  else resolved = sep === '/' ? 'MDY' : 'DMY'

  const [yStr, mon, day] =
    resolved === 'YMD' ? [a, nb, nc] : resolved === 'MDY' ? [c, na, nb] : [c, nb, na]
  if (yStr.length !== 4) return null
  const year = Number(yStr)
  if (!isValidDate(year, mon, day)) return null
  return `${year}-${pad(mon)}-${pad(day)}`
}
