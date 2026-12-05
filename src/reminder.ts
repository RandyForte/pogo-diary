// 9.4 Weekly upload reminder as a calendar file (.ics). Browsers can't reliably schedule notifications without a
// server, so the device's calendar does the reminding. Pure: builds the file's text.
import { addDays } from './stats'

/** 0 = Sunday … 6 = Saturday, like Date.getDay() */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

export interface ReminderOptions {
  weekday: Weekday
  /** Local time of day, HH:MM (24-hour) */
  time: string
  /** Link to the app, put in the event so it opens from the calendar */
  appUrl: string
  /** "Now", for the first date and the file's timestamp */
  now: Date
  /** Unique id for the event (random in the app; fixed in tests) */
  uid: string
}

export const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)

const pad = (n: number) => String(n).padStart(2, '0')
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** First date (ISO, local) on or after `now` falling on `weekday` whose reminder time hasn't passed yet */
export const firstReminderDate = (weekday: Weekday, time: string, now: Date): string => {
  const today = localIso(now)
  let ahead = (weekday - now.getDay() + 7) % 7
  const nowTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  if (ahead === 0 && time <= nowTime) ahead = 7
  return addDays(today, ahead)
}

/** Escape TEXT values (RFC 5545 §3.3.11) */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Fold content lines longer than 75 octets (RFC 5545 §3.1), without splitting a UTF-8 character */
export const foldLine = (line: string): string => {
  const enc = new TextEncoder()
  const parts: string[] = []
  let cur = ''
  let curBytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    const limit = parts.length === 0 ? 75 : 74 // continuation lines start with a space
    if (curBytes + b > limit) {
      parts.push(cur)
      cur = ''
      curBytes = 0
    }
    cur += ch
    curBytes += b
  }
  parts.push(cur)
  return parts.join('\r\n ')
}

/**
 * A weekly repeating 15-minute event with an alert at its start. Times are "floating" (no time zone), so it stays
 * at the chosen local time wherever the device is.
 */
export const weeklyReminderIcs = ({ weekday, time, appUrl, now, uid }: ReminderOptions): string => {
  const date = firstReminderDate(weekday, time, now).replace(/-/g, '')
  const hhmm = time.replace(':', '')
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PoGo Diary//Weekly reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${date}T${hhmm}00`,
    'DURATION:PT15M',
    `RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAYS[weekday]}`,
    `SUMMARY:${esc('Add a PoGo Diary screenshot')}`,
    `DESCRIPTION:${esc(`Take a screenshot of your Pokémon GO profile and add it to PoGo Diary: ${appUrl}`)}`,
    `URL:${appUrl}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc('Add a PoGo Diary screenshot')}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
