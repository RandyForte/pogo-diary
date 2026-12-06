// 10d.1 Should a freshly read screenshot be saved without the confirm form? Pure: same checks the form would show.
import type { ExtractedFields } from './extract'
import { type FormValues, type SnapshotData, type NameSuggestion, formFromFields, snapshotFromForm, sanityWarnings, savedTrainerNames } from './snapshot'
import type { PhotoDate } from './photoDate'

const LABELS: Record<keyof FormValues, string> = {
  trainerName: 'trainer name',
  capturedOn: 'captured-on date',
  capturedTime: 'time',
  level: 'level',
  levelXpCurrent: 'level XP',
  levelXpRequired: 'level XP needed',
  distanceKm: 'distance',
  pokemonCaught: 'Pokémon caught',
  pokestopsVisited: 'PokéStops visited',
  totalXp: 'total XP',
  startDate: 'start date',
}

export type AutoSaveCheck = { ok: true; data: SnapshotData } | { ok: false; reasons: string[] }

/**
 * Save automatically only when the reading is clean: every required value parsed, no sanity warnings (they catch
 * OCR slips like a total going down), a date from the screenshot / file name / today (not the "check it" file
 * date), and a name that matches a saved trainer (a new name may be a misread), unless there are no trainers yet.
 * A name that wasn't read at all only passes when there's a single saved trainer to default to.
 * Distances stay in km here, so no display-unit rounding.
 */
export const autoSaveCheck = (input: {
  fields: ExtractedFields
  taken: PhotoDate | null
  name: NameSuggestion
  saved: SnapshotData[]
  today: string
}): AutoSaveCheck => {
  const { fields, taken, name, saved, today } = input
  const form: FormValues = { ...formFromFields(fields, taken?.date ?? today, 'km', taken?.time ?? ''), trainerName: name.name }
  const result = snapshotFromForm(form, 'km')
  if (!result.data) {
    const missing = Object.keys(result.errors).map((k) => LABELS[k as keyof FormValues])
    return { ok: false, reasons: [`Not read clearly: ${missing.join(', ')}.`] }
  }
  const reasons: string[] = []
  if (taken?.source === 'file-date') reasons.push("The date came from the file's date, which can be when it was copied.")
  const names = savedTrainerNames(saved)
  if (name.reason === 'saved-trainer' && names.length > 1)
    reasons.push(`The name wasn't read, so it's set to ${result.data.trainerName}; check it's the right account.`)
  else if (names.length > 0 && !names.includes(result.data.trainerName))
    reasons.push(`“${result.data.trainerName}” is a new trainer name; check it isn't a misread.`)
  reasons.push(...sanityWarnings(result.data, saved, today))
  return reasons.length ? { ok: false, reasons } : { ok: true, data: result.data }
}
