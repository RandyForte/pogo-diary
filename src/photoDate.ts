// 10b.1 / 10c.2 When was a screenshot taken? Read from the image's own metadata, else its file name, else its file
// date. Pure (bytes + name + timestamp in, ISO date + optional HH:MM out); returns null rather than guessing.
// Internally each source gives "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM" (local time, as the device showed it).
import { isIsoDate, isTime } from './stats'

export type PhotoDateSource = 'metadata' | 'filename' | 'file-date'
export interface PhotoDate {
  /** ISO YYYY-MM-DD, as the device's clock showed it */
  date: string
  /** HH:MM local time, when the source has one */
  time?: string
  source: PhotoDateSource
}

/** Pokémon GO's first release; a profile screenshot can't be older */
export const EARLIEST = '2016-07-06'

/** A plausible capture date: a real date from the game's release up to today */
const plausible = (iso: string | null | undefined, today: string): iso is string =>
  !!iso && isIsoDate(iso) && iso >= EARLIEST && iso <= today

// ── EXIF (TIFF structure), as in JPEG APP1 and PNG eXIf ─────────────────────

const TAG_DATETIME = 0x0132
const TAG_EXIF_IFD = 0x8769
const TAG_DATETIME_ORIGINAL = 0x9003
const TAG_DATETIME_DIGITIZED = 0x9004

/** "2026:12:03 16:51:37" → "2026-12-03T16:51" (time left off if missing or blank) */
const exifDate = (s: string | null) => {
  const m = s?.match(/^(\d{4}):(\d{2}):(\d{2})(?: (\d{2}):(\d{2}))?/)
  if (!m) return null
  const time = m[4] ? `${m[4]}:${m[5]}` : ''
  return `${m[1]}-${m[2]}-${m[3]}${isTime(time) ? `T${time}` : ''}`
}

/** Date from a TIFF/EXIF block: DateTimeOriginal, then DateTimeDigitized, then DateTime. Never throws. */
export const exifDateFromTiff = (bytes: Uint8Array): string | null => {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const order = String.fromCharCode(bytes[0], bytes[1])
    if (order !== 'II' && order !== 'MM') return null
    const le = order === 'II'
    const u16 = (o: number) => view.getUint16(o, le)
    const u32 = (o: number) => view.getUint32(o, le)
    if (u16(2) !== 42) return null

    /** Tag → ASCII value (or offset for pointer tags) for one IFD */
    const readIfd = (offset: number) => {
      const out = new Map<number, string | number>()
      const count = u16(offset)
      for (let i = 0; i < count; i++) {
        const e = offset + 2 + i * 12
        const tag = u16(e)
        const type = u16(e + 2)
        const n = u32(e + 4)
        if (type === 2) {
          // ASCII: inline when it fits in 4 bytes, else at an offset
          const start = n <= 4 ? e + 8 : u32(e + 8)
          let s = ''
          for (let j = 0; j < n && start + j < bytes.length && bytes[start + j] !== 0; j++) s += String.fromCharCode(bytes[start + j])
          out.set(tag, s)
        } else if (type === 4 || type === 13) {
          out.set(tag, u32(e + 8))
        }
      }
      return out
    }

    const ifd0 = readIfd(u32(4))
    const exifOffset = ifd0.get(TAG_EXIF_IFD)
    const exif = typeof exifOffset === 'number' ? readIfd(exifOffset) : new Map<number, string | number>()
    for (const v of [exif.get(TAG_DATETIME_ORIGINAL), exif.get(TAG_DATETIME_DIGITIZED), ifd0.get(TAG_DATETIME)]) {
      const d = exifDate(typeof v === 'string' ? v : null)
      if (d) return d
    }
    return null
  } catch {
    return null // truncated or corrupt metadata
  }
}

// ── XMP (PNG iTXt / any text) ───────────────────────────────────────────────

/** First date among the XMP properties that mean "taken on" (element or attribute form) */
export const xmpDate = (xml: string): string | null => {
  for (const prop of ['exif:DateTimeOriginal', 'photoshop:DateCreated', 'xmp:CreateDate']) {
    const m = xml.match(new RegExp(`${prop}(?:>|="|=')\\s*(\\d{4}-\\d{2}-\\d{2})(?:T(\\d{2}:\\d{2}))?`))
    if (m) return isTime(m[2]) ? `${m[1]}T${m[2]}` : m[1]
  }
  return null
}

// ── Container formats ──────────────────────────────────────────────────────

const latin1 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return s
}

const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10]

const pngDate = (bytes: Uint8Array): string | null => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let fromXmp: string | null = null
  for (let i = 8; i + 8 <= bytes.length; ) {
    const len = view.getUint32(i)
    const type = latin1(bytes.subarray(i + 4, i + 8))
    const data = bytes.subarray(i + 8, Math.min(i + 8 + len, bytes.length))
    if (type === 'eXIf') {
      const d = exifDateFromTiff(data)
      if (d) return d
    } else if ((type === 'iTXt' || type === 'tEXt') && !fromXmp) {
      // XMP is stored uncompressed in iTXt under this keyword
      const text = latin1(data)
      if (text.startsWith('XML:com.adobe.xmp')) fromXmp = xmpDate(text)
    } else if (type === 'IEND') break
    i += 12 + len
  }
  return fromXmp
}

const jpegDate = (bytes: Uint8Array): string | null => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let fromXmp: string | null = null
  for (let i = 2; i + 4 <= bytes.length; ) {
    if (bytes[i] !== 0xff) return fromXmp
    const marker = bytes[i + 1]
    if (marker === 0xda || marker === 0xd9) break // start of image data / end: no more metadata
    const len = view.getUint16(i + 2)
    const seg = bytes.subarray(i + 4, Math.min(i + 2 + len, bytes.length))
    if (marker === 0xe1) {
      const head = latin1(seg.subarray(0, 29))
      if (head.startsWith('Exif\0\0')) {
        const d = exifDateFromTiff(seg.subarray(6))
        if (d) return d
      } else if (head.startsWith('http://ns.adobe.com/xap/1.0/') && !fromXmp) {
        fromXmp = xmpDate(latin1(seg))
      }
    }
    i += 2 + len
  }
  return fromXmp
}

/** Capture date from the image file's metadata (PNG or JPEG); null if none */
export const metadataDate = (bytes: Uint8Array): string | null => {
  try {
    if (PNG_SIG.every((b, i) => bytes[i] === b)) return pngDate(bytes)
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpegDate(bytes)
  } catch {
    // corrupt file: fall through
  }
  return null
}

// ── File names ─────────────────────────────────────────────────────────────

/**
 * Date in a file name: Screenshot_20250720-101530.png (Android), Screenshot 2025-07-20 at 10.15.30.png (Mac),
 * Screenshot 2025-07-20 101530.png (Windows), IMG_20250720_101530.jpg / PXL_20250720_101530123.jpg (cameras),
 * Screenshot_2025-07-20-10-15-30-123_com.nianticlabs.pokemongo.jpg. A year-month-day run, optionally separated, not
 * inside a longer number (except a following HHMMSS[mmm] time).
 */
export const filenameDate = (name: string): string | null => {
  const re = /(?<!\d)(20\d{2})([-_.]?)(\d{2})\2(\d{2})(?=\D|$|\d{6}(?:\d{3})?(?:\D|$))/g
  for (const m of name.matchAll(re)) {
    const iso = `${m[1]}-${m[3]}-${m[4]}`
    if (!isIsoDate(iso)) continue
    const time = filenameTime(name.slice(m.index! + m[0].length))
    return time ? `${iso}T${time}` : iso
  }
  return null
}

/**
 * Time right after the date in a file name: "-101530", "_101530", " 101530", "-10-15-30-123", " at 10.15.30",
 * " at 8.01.02 PM". Hours and minutes required; 12-hour clock when AM/PM follows.
 */
const filenameTime = (rest: string): string | null => {
  const m = rest.match(/^(?:[-_ T]|\s+at\s+|(?=\d{6}))(\d{1,2})[.:\-]?(\d{2})(?:[.:\-]?(\d{2}))?(?:\d{3})?(?:\s?([AaPp])\.?[Mm]\.?)?(?=\D|$)/)
  if (!m) return null
  let h = Number(m[1])
  const ampm = m[4]?.toLowerCase()
  if (ampm) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (ampm === 'p' ? 12 : 0)
  }
  const t = `${String(h).padStart(2, '0')}:${m[2]}`
  return isTime(t) ? t : null
}

const pad = (n: number) => String(n).padStart(2, '0')
const localDateTime = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "2026-12-03T16:51" → { date, time }; "2026-12-03" → { date } */
const split = (v: string) => {
  const [date, time] = v.split('T')
  return time ? { date, time } : { date }
}

/**
 * When a screenshot was taken: metadata, then file name, then the file's modified date. The modified date only
 * counts if it's before today: phones often hand over a fresh copy, so "today" says nothing.
 */
export const photoDate = (file: { bytes: Uint8Array; name: string; lastModified?: number }, today: string): PhotoDate | null => {
  const meta = metadataDate(file.bytes)
  if (meta && plausible(split(meta).date, today)) return { ...split(meta), source: 'metadata' }
  const named = filenameDate(file.name)
  if (named && plausible(split(named).date, today)) return { ...split(named), source: 'filename' }
  if (file.lastModified) {
    const modified = split(localDateTime(file.lastModified))
    if (plausible(modified.date, today) && modified.date < today) return { ...modified, source: 'file-date' }
  }
  return null
}

/** Hint shown next to "captured on" */
export const photoDateHint = (d: PhotoDate | null | undefined): string =>
  !d
    ? 'today: no date found in the screenshot'
    : d.source === 'metadata'
      ? 'from the screenshot'
      : d.source === 'filename'
        ? 'from the file name'
        : "from the file's date, check it"
