import { describe, it, expect } from 'vitest'
import { metadataDate, exifDateFromTiff, xmpDate, filenameDate, photoDate, photoDateHint, EARLIEST } from './photoDate'

// Node's fs, typed minimally: tsconfig covers src/ with browser types only. Tests run from the repo root.
const fs = (await import(/* @vite-ignore */ 'node:fs' as string)) as { readFileSync(p: string): Uint8Array }
const { cwd } = (await import(/* @vite-ignore */ 'node:process' as string)) as { cwd(): string }
const fixture = (name: string) => new Uint8Array(fs.readFileSync(`${cwd()}/fixtures/${name}`))
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/**
 * Minimal TIFF: IFD0 with DateTime and a pointer to an Exif IFD holding DateTimeOriginal (either can be left out).
 * Little-endian ('II') or big-endian ('MM').
 */
const tiff = ({ original, dateTime, le = true }: { original?: string; dateTime?: string; le?: boolean }) => {
  const buf = new Uint8Array(200)
  const v = new DataView(buf.buffer)
  buf.set(ascii(le ? 'II' : 'MM'))
  v.setUint16(2, 42, le)
  v.setUint32(4, 8, le)
  const ifd0 = [...(dateTime ? [[0x0132, 2, 20, 100]] : []), [0x8769, 4, 1, 60]]
  v.setUint16(8, ifd0.length, le)
  ifd0.forEach(([tag, type, n, val], i) => {
    const e = 10 + i * 12
    v.setUint16(e, tag, le)
    v.setUint16(e + 2, type, le)
    v.setUint32(e + 4, n, le)
    v.setUint32(e + 8, val, le)
  })
  const exif = original ? [[0x9003, 2, 20, 130]] : []
  v.setUint16(60, exif.length, le)
  exif.forEach(([tag, type, n, val], i) => {
    const e = 62 + i * 12
    v.setUint16(e, tag, le)
    v.setUint16(e + 2, type, le)
    v.setUint32(e + 4, n, le)
    v.setUint32(e + 8, val, le)
  })
  if (dateTime) buf.set(ascii(`${dateTime}\0`), 100)
  if (original) buf.set(ascii(`${original}\0`), 130)
  return buf
}

const jpegWith = (segment: Uint8Array) => {
  const len = new Uint8Array(2)
  new DataView(len.buffer).setUint16(0, segment.length + 2)
  return concat(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]), len, segment, new Uint8Array([0xff, 0xda, 0, 2, 0xff, 0xd9]))
}

const pngChunk = (type: string, data: Uint8Array) => {
  const len = new Uint8Array(4)
  new DataView(len.buffer).setUint32(0, data.length)
  return concat(len, ascii(type), data, new Uint8Array(4)) // CRC isn't checked
}
const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const XMP = `XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta><rdf:Description><photoshop:DateCreated>2025-07-20T10:15:30</photoshop:DateCreated></rdf:Description></x:xmpmeta>`

describe('metadataDate', () => {
  it('reads a real iPhone screenshot (PNG eXIf: DateTimeOriginal 2026:12:03)', () => {
    expect(metadataDate(fixture('t1.png'))).toBe('2026-12-03T16:51')
  })

  it('stripped Reddit JPEGs have none', () => {
    for (const f of ['t2.jpg', 't3.jpg', 't4.jpg', 't5.jpg']) expect(metadataDate(fixture(f))).toBeNull()
  })

  it('JPEG EXIF, little- and big-endian; DateTimeOriginal beats DateTime', () => {
    const exif = (t: Uint8Array) => jpegWith(concat(ascii('Exif\0\0'), t))
    expect(metadataDate(exif(tiff({ original: '2024:03:05 09:00:00', dateTime: '2025:01:01 00:00:00' })))).toBe('2024-03-05T09:00')
    expect(metadataDate(exif(tiff({ original: '2024:03:05 09:00:00', le: false })))).toBe('2024-03-05T09:00')
    expect(metadataDate(exif(tiff({ dateTime: '2023:11:30 22:10:00' })))).toBe('2023-11-30T22:10')
    expect(metadataDate(exif(tiff({ dateTime: '2023:11:30    :  :  ' })))).toBe('2023-11-30') // blank time
  })

  it('JPEG XMP segment', () => {
    expect(metadataDate(jpegWith(ascii(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmp:CreateDate="2022-08-01T12:00:00Z"/>`)))).toBe('2022-08-01T12:00')
  })

  it('PNG with only XMP (no eXIf)', () => {
    expect(metadataDate(concat(PNG_SIG, pngChunk('iTXt', ascii(XMP)), pngChunk('IEND', new Uint8Array())))).toBe('2025-07-20T10:15')
  })

  it('never throws on junk, truncated or unknown files', () => {
    expect(metadataDate(new Uint8Array())).toBeNull()
    expect(metadataDate(ascii('GIF89a...'))).toBeNull()
    expect(metadataDate(fixture('t1.png').subarray(0, 120))).toBeNull()
    expect(exifDateFromTiff(ascii('II*\0\xff\xff\xff\xff'))).toBeNull()
    expect(metadataDate(jpegWith(concat(ascii('Exif\0\0'), ascii('MM\0*\0\0\0\x08\0\x05'))))).toBeNull()
  })
})

describe('xmpDate', () => {
  it('element and attribute forms, preferring the original date', () => {
    expect(xmpDate('<exif:DateTimeOriginal>2021-01-02T03:04:05</exif:DateTimeOriginal><xmp:CreateDate>2022-01-01</xmp:CreateDate>')).toBe('2021-01-02T03:04')
    expect(xmpDate(`photoshop:DateCreated='2020-05-06'`)).toBe('2020-05-06')
    expect(xmpDate('<xmp:ModifyDate>2020-05-06</xmp:ModifyDate>')).toBeNull() // modified isn't taken
  })
})

describe('filenameDate', () => {
  it.each([
    ['Screenshot_20250720-101530.png', '2025-07-20T10:15'],
    ['Screenshot_20250720_101530_Pokemon GO.jpg', '2025-07-20T10:15'],
    ['Screenshot_2025-07-20-10-15-30-123_com.nianticlabs.pokemongo.jpg', '2025-07-20T10:15'],
    ['Screenshot 2025-07-20 at 10.15.30.png', '2025-07-20T10:15'],
    ['Screen Shot 2019-02-03 at 8.01.02 PM.png', '2019-02-03T20:01'],
    ['Screen Shot 2019-02-03 at 12.05.00 AM.png', '2019-02-03T00:05'],
    ['Screenshot 2025-07-20 101530.png', '2025-07-20T10:15'],
    ['IMG_20250720_101530.jpg', '2025-07-20T10:15'],
    ['PXL_20250720_101530123.jpg', '2025-07-20T10:15'],
    ['Screenshot_20250720101530.png', '2025-07-20T10:15'],
    ['Screenshot_2025-07-20.png', '2025-07-20'],
    ['Screenshot_20250720-256199.png', '2025-07-20'], // not a time
  ])('%s → %s', (name, date) => {
    expect(filenameDate(name)).toBe(date)
  })

  it.each([['IMG_1234.PNG'], ['t2.jpg'], ['photo-202507.png'], ['2025-13-40.png'], ['id_1202507201.png']])('%s → null', (name) => {
    expect(filenameDate(name)).toBeNull()
  })
})

describe('photoDate', () => {
  const today = '2026-12-05'
  const none = new Uint8Array()

  it('metadata first, then file name, then a file date before today', () => {
    expect(photoDate({ bytes: fixture('t1.png'), name: 'Screenshot_20250101-000000.png' }, today)).toEqual({
      date: '2026-12-03',
      time: '16:51',
      source: 'metadata',
    })
    expect(photoDate({ bytes: none, name: 'Screenshot_20250720-101530.png' }, today)).toEqual({ date: '2025-07-20', time: '10:15', source: 'filename' })
    expect(photoDate({ bytes: none, name: 'Screenshot_2025-07-20.png' }, today)).toEqual({ date: '2025-07-20', source: 'filename' })
    const lastModified = new Date(2024, 4, 6, 12, 7).getTime()
    expect(photoDate({ bytes: none, name: 'IMG_1.png', lastModified }, today)).toEqual({ date: '2024-05-06', time: '12:07', source: 'file-date' })
  })

  it("a file date of today is ignored (phones hand over fresh copies)", () => {
    expect(photoDate({ bytes: none, name: 'IMG_1.png', lastModified: new Date(2026, 11, 5, 9).getTime() }, today)).toBeNull()
  })

  it('skips implausible dates: before the game existed or in the future', () => {
    expect(photoDate({ bytes: none, name: 'Screenshot_20150101-000000.png' }, today)).toBeNull()
    expect(photoDate({ bytes: none, name: 'Screenshot_20270101-000000.png' }, today)).toBeNull()
    expect(photoDate({ bytes: fixture('t1.png'), name: 'x.png' }, '2026-12-01')).toBeNull() // taken "after" today
    expect(EARLIEST).toBe('2016-07-06')
  })

  it('hints say where the date came from', () => {
    expect(photoDateHint({ date: today, source: 'metadata' })).toBe('from the screenshot')
    expect(photoDateHint({ date: today, source: 'filename' })).toBe('from the file name')
    expect(photoDateHint({ date: today, source: 'file-date' })).toBe("from the file's date, check it")
    expect(photoDateHint(null)).toBe('today: no date found in the screenshot')
  })
})
