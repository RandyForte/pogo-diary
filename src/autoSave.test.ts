import { describe, it, expect } from 'vitest'
import { autoSaveCheck } from './autoSave'
import type { SnapshotData } from './snapshot'
import type { ExtractedFields } from './extract'

const fields: ExtractedFields = {
  trainerName: 'Lilyp101',
  level: 47,
  levelXp: { current: 39774767, required: 41000000 },
  distanceKm: 12592.1,
  pokemonCaught: 66369,
  pokestopsVisited: 11779,
  totalXp: 139774767,
  startDate: '2016-07-14',
}
const today = '2025-07-20'
const earlier: SnapshotData = {
  trainerName: 'Lilyp101',
  capturedOn: '2025-07-13',
  level: 47,
  levelXp: null,
  distanceKm: 12550,
  pokemonCaught: 66000,
  pokestopsVisited: 11700,
  totalXp: 139000000,
  startDate: '2016-07-14',
}
const name = (n: string, reason: 'saved-trainer' | 'matched-saved' | null = null) => ({ name: n, reason })

describe('autoSaveCheck', () => {
  it('clean reading of a known trainer → saves, with the screenshot date and time, distance in km', () => {
    const r = autoSaveCheck({ fields, taken: { date: today, time: '08:10', source: 'metadata' }, name: name('Lilyp101'), saved: [earlier], today })
    expect(r).toEqual({
      ok: true,
      data: { ...fields, trainerName: 'Lilyp101', capturedOn: today, capturedTime: '08:10' },
    })
  })

  it('no date found → today; the very first trainer is fine', () => {
    const r = autoSaveCheck({ fields, taken: null, name: name('Lilyp101'), saved: [], today })
    expect(r.ok && r.data.capturedOn).toBe(today)
    expect(r.ok && 'capturedTime' in r.data).toBe(false)
  })

  it('a misread name matched to the saved trainer still saves (under the saved spelling)', () => {
    const r = autoSaveCheck({ fields: { ...fields, trainerName: 'Lilypl01' }, taken: null, name: name('Lilyp101', 'matched-saved'), saved: [earlier], today })
    expect(r.ok && r.data.trainerName).toBe('Lilyp101')
  })

  it('name not read: fine with one saved trainer, asks with several', () => {
    const one = autoSaveCheck({ fields: { ...fields, trainerName: null }, taken: null, name: name('Lilyp101', 'saved-trainer'), saved: [earlier], today })
    expect(one.ok).toBe(true)
    const alt = { ...earlier, trainerName: 'AltAcct', capturedOn: '2025-07-01', pokemonCaught: 100, pokestopsVisited: 50, distanceKm: 10, totalXp: 1000 }
    const two = autoSaveCheck({ fields: { ...fields, trainerName: null }, taken: null, name: name('Lilyp101', 'saved-trainer'), saved: [earlier, alt], today })
    expect(!two.ok && two.reasons).toEqual(["The name wasn't read, so it's set to Lilyp101; check it's the right account."])
  })

  it('missing values → asks, naming them', () => {
    const r = autoSaveCheck({ fields: { ...fields, pokemonCaught: null, startDate: null }, taken: null, name: name('Lilyp101'), saved: [earlier], today })
    expect(r).toEqual({ ok: false, reasons: ['Not read clearly: start date, Pokémon caught.'] })
    const noName = autoSaveCheck({ fields: { ...fields, trainerName: null }, taken: null, name: name(''), saved: [], today })
    expect(noName).toEqual({ ok: false, reasons: ['Not read clearly: trainer name.'] })
  })

  it("a date from the file's own date → asks", () => {
    const r = autoSaveCheck({ fields, taken: { date: '2025-07-19', source: 'file-date' }, name: name('Lilyp101'), saved: [earlier], today })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.reasons[0]).toMatch(/file's date/)
  })

  it('a new name when trainers are already saved → asks', () => {
    const r = autoSaveCheck({ fields: { ...fields, trainerName: 'Xyz' }, taken: null, name: name('Xyz'), saved: [earlier], today })
    expect(!r.ok && r.reasons).toEqual(['“Xyz” is a new trainer name; check it isn\'t a misread.'])
  })

  it('sanity warnings (e.g. a total went down, same-day duplicate) → asks', () => {
    const lower = autoSaveCheck({ fields: { ...fields, pokemonCaught: 65000 }, taken: null, name: name('Lilyp101'), saved: [earlier], today })
    expect(!lower.ok && lower.reasons.some((x) => x.startsWith('Pokémon caught went down'))).toBe(true)
    const dup = autoSaveCheck({ fields, taken: { date: '2025-07-13', source: 'filename' }, name: name('Lilyp101'), saved: [earlier], today })
    expect(!dup.ok && dup.reasons.some((x) => x.startsWith('There is already a snapshot'))).toBe(true)
  })
})
