import { describe, it, expect } from 'vitest'
import {
  type SnapshotData,
  type FormValues,
  todayIso,
  formFromFields,
  formFromSnapshot,
  snapshotFromForm,
  groupByTrainer,
  sanityWarnings,
  editDistance,
  suggestTrainerName,
  savedTrainerNames,
} from './snapshot'

const fields = {
  trainerName: 'Lilyp101',
  level: 47,
  levelXp: { current: 39774767, required: 21000000 },
  distanceKm: 12592.1,
  pokemonCaught: 66369,
  pokestopsVisited: 11779,
  totalXp: 139774767,
  startDate: '2016-07-14',
}

const snap = (over: Partial<SnapshotData> = {}): SnapshotData => ({
  ...fields,
  capturedOn: '2025-07-20',
  ...over,
})

describe('todayIso', () => {
  it('uses the local date, zero-padded', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('form ↔ snapshot', () => {
  it('pre-fills from OCR, blanks for missing values, captured-on defaults to today', () => {
    const v = formFromFields({ ...fields, trainerName: null, levelXp: null }, '2026-12-04')
    expect(v).toEqual({
      trainerName: '',
      capturedOn: '2026-12-04',
      capturedTime: '',
      level: '47',
      levelXpCurrent: '',
      levelXpRequired: '',
      distanceKm: '12592.1',
      pokemonCaught: '66369',
      pokestopsVisited: '11779',
      totalXp: '139774767',
      startDate: '2016-07-14',
    })
  })

  it('round-trips a snapshot through the form', () => {
    const s = snap()
    expect(snapshotFromForm(formFromSnapshot(s))).toEqual({ data: s, errors: null })
  })

  it('accepts numbers typed with separators and trims whitespace', () => {
    const v: FormValues = {
      ...formFromSnapshot(snap()),
      trainerName: '  Lilyp101 ',
      pokemonCaught: '66,369',
      distanceKm: '12,592.1 km',
      totalXp: '139.774.767',
    }
    expect(snapshotFromForm(v).data).toMatchObject({
      trainerName: 'Lilyp101',
      pokemonCaught: 66369,
      distanceKm: 12592.1,
      totalXp: 139774767,
    })
  })

  it('miles: the form shows miles and saves km', () => {
    const v = formFromSnapshot(snap({ distanceKm: 16.09344 }), 'mi')
    expect(v.distanceKm).toBe('10')
    expect(snapshotFromForm(v, 'mi').data?.distanceKm).toBeCloseTo(16.09344, 6)
    expect(snapshotFromForm({ ...v, distanceKm: '5 km' }, 'mi').data?.distanceKm).toBe(5)
    expect(formFromFields({ ...fields, distanceKm: 1609.344 }, '2026-12-04', 'mi').distanceKm).toBe('1000')
  })

  it('capture time is optional: kept when given, absent when blank', () => {
    const withTime = snap({ capturedTime: '08:15' })
    expect(snapshotFromForm(formFromSnapshot(withTime))).toEqual({ data: withTime, errors: null })
    expect(formFromFields(fields, '2026-12-04', 'km', '21:40').capturedTime).toBe('21:40')
    expect(snapshotFromForm(formFromSnapshot(snap())).data).not.toHaveProperty('capturedTime')
  })

  it('level XP is optional', () => {
    const v = { ...formFromSnapshot(snap()), levelXpCurrent: '', levelXpRequired: '' }
    expect(snapshotFromForm(v).data?.levelXp).toBeNull()
  })

  it('reports every problem at once', () => {
    const v: FormValues = {
      trainerName: ' ',
      capturedOn: '',
      capturedTime: '25:00',
      level: '99',
      levelXpCurrent: '5',
      levelXpRequired: '',
      distanceKm: 'far',
      pokemonCaught: '1.5',
      pokestopsVisited: '',
      totalXp: 'x',
      startDate: '2016-13-45',
    }
    expect(snapshotFromForm(v)).toEqual({
      data: null,
      errors: {
        trainerName: 'Required',
        capturedOn: 'Required',
        startDate: 'Not a valid date',
        capturedTime: 'Not a valid time',
        level: 'Must be 1–80',
        levelXpRequired: 'Fill in both, or neither',
        distanceKm: 'Not a distance',
        pokemonCaught: 'Not a whole number',
        pokestopsVisited: 'Required',
        totalXp: 'Not a whole number',
      },
    })
  })
})

describe('groupByTrainer', () => {
  it('groups case-insensitively, sorts snapshots by date and groups by name, shows latest spelling', () => {
    const a1 = snap({ trainerName: 'lilyp101', capturedOn: '2025-07-01' })
    const a2 = snap({ trainerName: 'Lilyp101', capturedOn: '2025-07-20' })
    const b = snap({ trainerName: 'Alt', capturedOn: '2025-07-10' })
    const groups = groupByTrainer([a2, b, a1])
    expect(groups.map((g) => g.trainerName)).toEqual(['Alt', 'Lilyp101'])
    expect(groups[1].snapshots).toEqual([a1, a2])
  })

  it('empty list → no groups', () => {
    expect(groupByTrainer([])).toEqual([])
  })
})

describe('sanityWarnings', () => {
  const today = '2026-12-04'
  const prev = snap({ capturedOn: '2025-07-13' })

  it('no warnings for a normal week of play', () => {
    const draft = snap({ capturedOn: '2025-07-20', pokemonCaught: 66369 + 700, distanceKm: 12592.1 + 30, totalXp: 139774767 + 500_000 })
    expect(sanityWarnings(draft, [prev], today)).toEqual([])
  })

  it('first snapshot for a trainer: only self-consistency checks', () => {
    expect(sanityWarnings(snap(), [], today)).toEqual([])
    expect(sanityWarnings(snap({ capturedOn: '2027-01-01' }), [], today)).toEqual([
      'Captured-on date 2027-01-01 is in the future.',
    ])
    expect(sanityWarnings(snap({ capturedOn: '2016-01-01' }), [], today)).toEqual([
      'Captured-on date 2016-01-01 is before the start date 2016-07-14.',
    ])
  })

  it('total went down since the previous snapshot', () => {
    const w = sanityWarnings(snap({ pokemonCaught: 66000 }), [prev], today)
    expect(w).toEqual([`Pokémon caught went down since 2025-07-13 (${(66369).toLocaleString()} → ${(66000).toLocaleString()}).`])
  })

  it('total higher than a later snapshot (backfilling an old screenshot)', () => {
    const later = snap({ capturedOn: '2025-08-01' })
    const w = sanityWarnings(snap({ capturedOn: '2025-07-25', totalXp: 139774767 + 1 }), [later], today)
    expect(w).toEqual([`Total XP is higher than the later snapshot on 2025-08-01 (${(139774767).toLocaleString()}).`])
  })

  it('start date changed', () => {
    expect(sanityWarnings(snap({ startDate: '2016-07-15' }), [prev], today)).toContain(
      'Start date 2016-07-15 differs from earlier snapshots (2016-07-14).',
    )
  })

  it('implausible rate (e.g. OCR dropped or added a digit)', () => {
    const w = sanityWarnings(snap({ pokestopsVisited: 117790 }), [prev], today)
    expect(w).toHaveLength(1)
    expect(w[0]).toMatch(/^PokéStops visited rose .*\/day since 2025-07-13, which seems implausible\.$/)
  })

  it('same-day duplicate and level going down', () => {
    const w = sanityWarnings(snap({ capturedOn: '2025-07-13', level: 46 }), [prev], today)
    expect(w).toContain('There is already a snapshot for Lilyp101 on 2025-07-13. Add the time to keep both.')
    const w2 = sanityWarnings(snap({ level: 46 }), [prev], today)
    expect(w2).toContain('Level went down since 2025-07-13 (47 → 46).')
  })

  it('several uploads on one day are fine when their times differ', () => {
    const morning = { ...prev, capturedTime: '08:10' }
    const evening = snap({ capturedOn: '2025-07-13', capturedTime: '21:40', pokemonCaught: prev.pokemonCaught + 300 })
    expect(sanityWarnings(evening, [morning], today).filter((x) => x.startsWith('There is already'))).toEqual([])
    expect(sanityWarnings({ ...evening, capturedTime: '08:10' }, [morning], today)).toContain(
      'There is already a snapshot for Lilyp101 on 2025-07-13 at 08:10.',
    )
  })

  it('only compares with the same trainer (case-insensitive)', () => {
    const other = snap({ trainerName: 'Alt', pokemonCaught: 999999 })
    expect(sanityWarnings(snap(), [other], today)).toEqual([])
    const sameDifferentCase = snap({ trainerName: 'LILYP101', capturedOn: '2025-07-13', pokemonCaught: 999999 })
    expect(sanityWarnings(snap(), [sameDifferentCase], today)).toHaveLength(1)
  })
})

describe('trainer name suggestion (10c.1)', () => {
  const saved = [
    snap({ trainerName: 'Lilyp101', capturedOn: '2025-07-20' }),
    snap({ trainerName: 'AshKetch', capturedOn: '2025-07-25' }),
    snap({ trainerName: 'Mo', capturedOn: '2025-07-01' }),
  ]

  it('edit distance', () => {
    expect(editDistance('lilyp101', 'lilypl01')).toBe(1)
    expect(editDistance('abc', 'abc')).toBe(0)
    expect(editDistance('', 'abc')).toBe(3)
    expect(editDistance('kitten', 'sitting')).toBe(3)
  })

  it('no OCR name → the most recently updated saved trainer', () => {
    expect(suggestTrainerName(null, saved)).toEqual({ name: 'AshKetch', reason: 'saved-trainer' })
    expect(suggestTrainerName('  ', saved)).toEqual({ name: 'AshKetch', reason: 'saved-trainer' })
    expect(suggestTrainerName(null, [])).toEqual({ name: '', reason: null })
  })

  it('same name ignoring case → the saved spelling', () => {
    expect(suggestTrainerName('lilyp101', saved)).toEqual({ name: 'Lilyp101', reason: 'matched-saved' })
    expect(suggestTrainerName('Lilyp101', saved)).toEqual({ name: 'Lilyp101', reason: null })
  })

  it('an OCR slip or two away from exactly one saved name → that name', () => {
    expect(suggestTrainerName('Lilypl01', saved)).toEqual({ name: 'Lilyp101', reason: 'matched-saved' }) // 1 → l
    expect(suggestTrainerName('AshKetcn', saved)).toEqual({ name: 'AshKetch', reason: 'matched-saved' })
    expect(suggestTrainerName('LiIypl0l', saved)).toEqual({ name: 'LiIypl0l', reason: null }) // too far: a new trainer
  })

  it('short names allow one slip only; ambiguous matches keep the OCR reading', () => {
    expect(suggestTrainerName('Mx', saved)).toEqual({ name: 'Mo', reason: 'matched-saved' })
    expect(suggestTrainerName('Bob', saved)).toEqual({ name: 'Bob', reason: null })
    const twins = [snap({ trainerName: 'Abc1' }), snap({ trainerName: 'Abc3' })]
    expect(suggestTrainerName('Abc2', twins)).toEqual({ name: 'Abc2', reason: null })
  })

  it('saved names for the suggestions list', () => {
    expect(savedTrainerNames(saved)).toEqual(['AshKetch', 'Lilyp101', 'Mo'])
  })
})
