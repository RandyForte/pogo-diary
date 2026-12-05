import { describe, it, expect } from 'vitest'
import { weeklyReminderIcs, firstReminderDate, foldLine, isTime } from './reminder'

// Saturday 2026-12-05, 10:30 local time
const now = new Date(2026, 11, 5, 10, 30)

describe('firstReminderDate', () => {
  it('next matching weekday', () => {
    expect(firstReminderDate(0, '19:00', now)).toBe('2026-12-06') // Sunday
    expect(firstReminderDate(1, '08:00', now)).toBe('2026-12-07') // Monday
    expect(firstReminderDate(5, '08:00', now)).toBe('2026-12-11') // Friday
  })

  it('today if the time is still ahead, else a week later', () => {
    expect(firstReminderDate(6, '19:00', now)).toBe('2026-12-05')
    expect(firstReminderDate(6, '10:30', now)).toBe('2026-12-12')
    expect(firstReminderDate(6, '09:00', now)).toBe('2026-12-12')
  })

  it('crosses month and year ends', () => {
    expect(firstReminderDate(4, '12:00', new Date(2026, 11, 31, 13, 0))).toBe('2027-01-07')
  })
})

describe('isTime', () => {
  it('accepts 24-hour HH:MM only', () => {
    expect(isTime('00:00')).toBe(true)
    expect(isTime('23:59')).toBe(true)
    expect(isTime('24:00')).toBe(false)
    expect(isTime('7:00')).toBe(false)
    expect(isTime('')).toBe(false)
  })
})

describe('foldLine', () => {
  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:hi')).toBe('SUMMARY:hi')
  })

  it('folds at 75 octets, continuation lines start with a space, never splits a character', () => {
    const line = `DESCRIPTION:${'é'.repeat(80)}`
    const folded = foldLine(line)
    const parts = folded.split('\r\n')
    expect(parts.length).toBeGreaterThan(1)
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75)
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true)
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line)
  })
})

describe('weeklyReminderIcs', () => {
  const ics = weeklyReminderIcs({ weekday: 0, time: '19:00', appUrl: 'https://example.org/pogo-diary/', now, uid: 'abc@pogo-diary' })
  const unfolded = ics.replace(/\r\n /g, '')
  const lines = unfolded.split('\r\n')

  it('is a CRLF calendar with one weekly event', () => {
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n')
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines).toContain('VERSION:2.0')
    expect(lines).toContain('UID:abc@pogo-diary')
    expect(lines).toContain(`DTSTAMP:${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`)
    expect(lines).toContain('DTSTART:20261206T190000') // floating local time, first Sunday
    expect(lines).toContain('RRULE:FREQ=WEEKLY;BYDAY=SU')
    expect(lines).toContain('DURATION:PT15M')
    expect(lines).toContain('TRIGGER:PT0M')
    expect(lines).toContain('URL:https://example.org/pogo-diary/')
  })

  it('escapes text and links the app in the description', () => {
    expect(lines).toContain('DESCRIPTION:Take a screenshot of your Pokémon GO profile and add it to PoGo Diary: https://example.org/pogo-diary/')
    const commas = weeklyReminderIcs({ weekday: 1, time: '08:05', appUrl: 'https://x.test/a,b;c', now, uid: 'u' })
    expect(commas.replace(/\r\n /g, '')).toContain('PoGo Diary: https://x.test/a\\,b\;c')
    expect(commas).toContain('BYDAY=MO')
    expect(commas).toContain('DTSTART:20261207T080500')
  })

  it('keeps every line within 75 octets', () => {
    for (const l of ics.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })
})
