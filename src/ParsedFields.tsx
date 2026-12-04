import type { ExtractedFields } from './extract'

const fmtInt = (n: number) => n.toLocaleString()

const ROWS: { label: string; value: (f: ExtractedFields) => string | null }[] = [
  { label: 'Trainer', value: (f) => f.trainerName },
  { label: 'Level', value: (f) => (f.level === null ? null : String(f.level)) },
  {
    label: 'Level XP',
    value: (f) => (f.levelXp ? `${fmtInt(f.levelXp.current)} / ${fmtInt(f.levelXp.required)}` : null),
  },
  {
    label: 'Distance Walked',
    value: (f) =>
      f.distanceKm === null ? null : `${f.distanceKm.toLocaleString(undefined, { maximumFractionDigits: 1 })} km`,
  },
  { label: 'Pokémon Caught', value: (f) => (f.pokemonCaught === null ? null : fmtInt(f.pokemonCaught)) },
  { label: 'PokéStops Visited', value: (f) => (f.pokestopsVisited === null ? null : fmtInt(f.pokestopsVisited)) },
  { label: 'Total XP', value: (f) => (f.totalXp === null ? null : fmtInt(f.totalXp)) },
  { label: 'Start Date', value: (f) => f.startDate },
]

/** Read-only view of what was parsed from the screenshot; missing values are flagged, not hidden. */
export function ParsedFields({ fields }: { fields: ExtractedFields }) {
  return (
    <table aria-label="Parsed stats" style={{ margin: '10px auto', borderCollapse: 'collapse' }}>
      <tbody>
        {ROWS.map(({ label, value }) => {
          const v = value(fields)
          return (
            <tr key={label}>
              <th scope="row" style={{ textAlign: 'left', padding: '4px 12px', fontWeight: 'normal' }}>
                {label}
              </th>
              <td
                style={{
                  textAlign: 'right',
                  padding: '4px 12px',
                  fontWeight: v === null ? 'normal' : 'bold',
                  color: v === null ? '#999' : undefined,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {v ?? 'not found'}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
