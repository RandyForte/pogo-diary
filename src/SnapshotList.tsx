import { type Snapshot, groupByTrainer } from './snapshot'
import { useSettings, fromKm } from './settings'

const fmt = (n: number, digits = 0) => n.toLocaleString(undefined, { maximumFractionDigits: digits })

interface Props {
  snapshots: Snapshot[]
  onEdit: (id: string) => void
  onDelete: (id: string) => void
}

/** "2025-07-20" or "2025-07-20 08:15" */
const when = (s: Snapshot) => (s.capturedTime ? `${s.capturedOn} ${s.capturedTime}` : s.capturedOn)

const cell = { padding: '3px 8px', textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' as const }

/** Saved snapshots, one table per trainer, oldest first */
export function SnapshotList({ snapshots, onEdit, onDelete }: Props) {
  const unit = useSettings().settings.distanceUnit
  if (snapshots.length === 0) return <p style={{ color: '#888' }}>No snapshots saved yet.</p>

  return (
    <div>
      {groupByTrainer(snapshots).map(({ trainerName, snapshots: list }) => (
        <section key={trainerName} aria-label={`Snapshots for ${trainerName}`} style={{ marginBottom: 20 }}>
          <h3 style={{ marginBottom: 4 }}>
            {trainerName} <span style={{ color: '#888', fontWeight: 'normal' }}>({list.length})</span>
          </h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ margin: '0 auto', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...cell, textAlign: 'left' }}>Captured on</th>
                  <th style={cell}>Level</th>
                  <th style={cell}>Distance ({unit})</th>
                  <th style={cell}>Caught</th>
                  <th style={cell}>PokéStops</th>
                  <th style={cell}>Total XP</th>
                  <th style={cell}>
                    <span style={{ position: 'absolute', left: -9999 }}>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td style={{ ...cell, textAlign: 'left', whiteSpace: 'nowrap' }}>
                      {s.capturedOn}
                      {s.capturedTime && <span style={{ color: '#666' }}> {s.capturedTime}</span>}
                    </td>
                    <td style={cell}>{s.level}</td>
                    <td style={cell}>{fmt(fromKm(s.distanceKm, unit), 1)}</td>
                    <td style={cell}>{fmt(s.pokemonCaught)}</td>
                    <td style={cell}>{fmt(s.pokestopsVisited)}</td>
                    <td style={cell}>{fmt(s.totalXp)}</td>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                      <button type="button" onClick={() => onEdit(s.id)} aria-label={`Edit snapshot from ${when(s)}`}>
                        Edit
                      </button>{' '}
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete the ${when(s)} snapshot for ${s.trainerName}?`)) onDelete(s.id)
                        }}
                        aria-label={`Delete snapshot from ${when(s)}`}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  )
}
