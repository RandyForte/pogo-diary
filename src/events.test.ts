import { describe, it, expect } from 'vitest'
import type { SnapshotData } from './snapshot'
import { intervals } from './stats'
import {
  presetEnd,
  eventDays,
  sortEvents,
  eventFromForm,
  eventFormFromEvent,
  eventDaySet,
  intervalDays,
  eventComparison,
  eventsInInterval,
  type EventData,
} from './events'

const base: SnapshotData = {
  trainerName: 'Ash',
  capturedOn: '2026-01-01',
  level: 45,
  levelXp: null,
  distanceKm: 1000,
  pokemonCaught: 10_000,
  pokestopsVisited: 5_000,
  totalXp: 50_000_000,
  startDate: '2025-01-01',
}
const snap = (capturedOn: string, pokemonCaught: number, distanceKm = 1000): SnapshotData => ({
  ...base,
  capturedOn,
  pokemonCaught,
  distanceKm,
  totalXp: base.totalXp + pokemonCaught, // keeps one-per-day ordering sane
})
const cd: EventData = { name: 'Community Day', startDate: '2026-01-18', endDate: '2026-01-18' }

describe('event basics', () => {
  it('preset end dates and lengths', () => {
    expect(presetEnd('2026-07-11', 2)).toBe('2026-07-12')
    expect(presetEnd('2026-01-18', 1)).toBe('2026-01-18')
    expect(eventDays({ name: 'GO Fest', startDate: '2026-07-11', endDate: '2026-07-12' })).toBe(2)
  })

  it('sorts oldest first, then by name', () => {
    const list = [cd, { name: 'B', startDate: '2026-01-01', endDate: '2026-01-01' }, { name: 'A', startDate: '2026-01-01', endDate: '2026-01-02' }]
    expect(sortEvents(list).map((e) => e.name)).toEqual(['A', 'B', 'Community Day'])
  })

  it('event day set covers every day, both ends included, across months', () => {
    expect([...eventDaySet([{ name: 'x', startDate: '2026-01-30', endDate: '2026-02-02' }])]).toEqual([
      '2026-01-30',
      '2026-01-31',
      '2026-02-01',
      '2026-02-02',
    ])
  })

  it('an interval covers its first day up to the day before the next upload', () => {
    expect(intervalDays({ from: { capturedOn: '2026-01-18' }, to: { capturedOn: '2026-01-19' } })).toEqual(['2026-01-18'])
    expect(intervalDays({ from: { capturedOn: '2026-01-10' }, to: { capturedOn: '2026-01-13' } })).toHaveLength(3)
  })
})

describe('event form', () => {
  it('a blank end date means a one-day event; trims the name', () => {
    expect(eventFromForm({ name: ' Community Day ', startDate: '2026-01-18', endDate: '' })).toEqual({ data: cd, errors: null })
  })

  it('reports missing, invalid, reversed and overlong dates', () => {
    expect(eventFromForm({ name: '', startDate: '', endDate: '' }).errors).toEqual({ name: 'Required', startDate: 'Required' })
    expect(eventFromForm({ name: 'x', startDate: '2026-02-30', endDate: '' }).errors).toEqual({ startDate: 'Not a valid date' })
    expect(eventFromForm({ name: 'x', startDate: '2026-01-18', endDate: '2026-01-17' }).errors).toEqual({ endDate: 'Before the start date' })
    expect(eventFromForm({ name: 'x', startDate: '2026-01-18', endDate: '2027-01-18' }).errors).toEqual({ endDate: 'Longer than 120 days' })
  })

  it('round-trips, showing a one-day event with a blank end', () => {
    expect(eventFormFromEvent(cd)).toEqual({ name: 'Community Day', startDate: '2026-01-18', endDate: '' })
    const fest = { name: 'GO Fest', startDate: '2026-07-11', endDate: '2026-07-12' }
    expect(eventFromForm(eventFormFromEvent(fest)).data).toEqual(fest)
  })
})

describe('eventComparison', () => {
  // Weekly uploads at ~20/day, plus uploads on Community Day morning and the morning after (300 that day)
  const list = [
    snap('2026-01-04', 10_000),
    snap('2026-01-11', 10_140), // 7 days, 20/day, no event days
    snap('2026-01-18', 10_280), // 7 days, 20/day
    snap('2026-01-19', 10_580), // CD: 1 day, 300/day
    snap('2026-01-25', 10_700), // 6 days, 20/day
  ]

  it('splits gaps into during events (mostly event days) and other days (none), time-weighted', () => {
    const c = eventComparison(list, [cd])
    expect(c.during).toMatchObject({ days: 1, intervals: 1 })
    expect(c.during!.perDay.pokemonCaught).toBe(300)
    expect(c.other).toMatchObject({ days: 20, intervals: 3 })
    expect(c.other!.perDay.pokemonCaught).toBe(20)
    expect(c.ratio.pokemonCaught).toBe(15)
    expect(c.ratio.distanceKm).toBeNull() // no distance at all on other days → no ratio
    expect(c.mixed).toBe(0)
    expect(c.perEvent).toEqual([{ event: cd, intervals: [intervals(list)[2]], perDay: intervals(list)[2].perDay, share: 1 }])
  })

  it('a gap with a few event days is left out of both sides, and the event has no matching gap', () => {
    const weekly = [snap('2026-01-11', 10_000), snap('2026-01-18', 10_140), snap('2026-01-25', 10_500), snap('2026-02-01', 10_640)]
    // CD on 01-18 falls in the 01-18 → 01-25 gap (1 of 7 days)
    const c = eventComparison(weekly, [cd])
    expect(c.during).toBeNull()
    expect(c.mixed).toBe(1)
    expect(c.other).toMatchObject({ days: 14, intervals: 2 })
    expect(c.ratio.pokemonCaught).toBeNull()
    expect(c.perEvent[0]).toMatchObject({ intervals: [], perDay: null })
    expect(c.perEvent[0].share).toBeCloseTo(1 / 7)
  })

  it('a two-day event in a three-day gap counts as during (2/3 ≥ half)', () => {
    const fest = { name: 'GO Fest', startDate: '2026-07-11', endDate: '2026-07-12' }
    const c = eventComparison([snap('2026-07-10', 10_000), snap('2026-07-13', 10_900)], [fest])
    expect(c.during).toMatchObject({ days: 3, intervals: 1 })
    expect(c.during!.perDay.pokemonCaught).toBe(300)
    expect(c.other).toBeNull()
  })

  it('no events or no gaps: nothing to compare', () => {
    expect(eventComparison(list, [])).toMatchObject({ during: null, mixed: 0, perEvent: [] })
    expect(eventComparison([list[0]], [cd])).toMatchObject({ during: null, other: null, perEvent: [{ intervals: [], perDay: null, share: 0 }] })
  })
})

describe('eventComparison per event', () => {
  it('combines every gap mostly inside a multi-day event (daily uploads), time-weighted', () => {
    const fest = { name: 'GO Fest', startDate: '2026-07-11', endDate: '2026-07-12' }
    const daily = [snap('2026-07-04', 10_000), snap('2026-07-11', 10_140), snap('2026-07-12', 10_440), snap('2026-07-13', 10_540)]
    const c = eventComparison(daily, [fest])
    expect(c.perEvent[0].intervals.map((iv) => iv.from.capturedOn)).toEqual(['2026-07-11', '2026-07-12'])
    expect(c.perEvent[0].perDay?.pokemonCaught).toBe(200) // (300 + 100) / 2 days
  })
})

describe('eventsInInterval', () => {
  it('names events overlapping the gap’s days', () => {
    const ivDays = (from: string, to: string) => ({ from: { capturedOn: from }, to: { capturedOn: to } })
    expect(eventsInInterval(ivDays('2026-01-18', '2026-01-19'), [cd])).toEqual([cd])
    expect(eventsInInterval(ivDays('2026-01-11', '2026-01-18'), [cd])).toEqual([]) // ends the day before
    expect(eventsInInterval(ivDays('2026-01-19', '2026-01-25'), [cd])).toEqual([])
  })
})
