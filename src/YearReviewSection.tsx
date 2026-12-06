// Year in review (11.2–11.3): pick a year, see the card, share it or save it as a PNG. The card follows the
// dashboard's trainer picker.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SnapshotData } from './snapshot'
import { METRICS } from './stats'
import { yearSummary, reviewYears, MIN_YEAR_DAYS } from './yearReview'
import { yearCardView } from './yearCard'
import type { DistanceUnit } from './parse'
import { downloadBlob } from './download'
import { drawYearCard, CARD_WIDTH, CARD_HEIGHT } from './charts/drawYearCard'
import { CHART } from './charts/theme'

const th = { padding: '2px 8px', textAlign: 'right' as const, fontWeight: 600 }
const td = { padding: '2px 8px', textAlign: 'right' as const }
const left = { textAlign: 'left' as const }
const SHORT = { pokemonCaught: 'Caught', pokestopsVisited: 'PokéStops', totalXp: 'XP' }

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => (canvas.toBlob ? canvas.toBlob(resolve, 'image/png') : resolve(null)))

interface Props {
  /** One trainer's snapshots, distances already in `unit` */
  snapshots: SnapshotData[]
  unit: DistanceUnit
  today: string
}

export function YearReviewSection({ snapshots, unit, today }: Props) {
  const years = useMemo(() => reviewYears(snapshots), [snapshots])
  const [picked, setPicked] = useState<number | null>(null)
  const year = picked !== null && years.includes(picked) ? picked : years[0]
  const view = useMemo(() => {
    const y = year === undefined ? null : yearSummary(snapshots, year)
    return y ? yearCardView(y, unit, today) : null
  }, [snapshots, year, unit, today])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const ctx = view && canvasRef.current?.getContext('2d')
    if (ctx) drawYearCard(ctx, view)
  }, [view])

  const file = async () => {
    const blob = canvasRef.current && (await toBlob(canvasRef.current))
    return blob && view ? new File([blob], view.fileName, { type: 'image/png' }) : null
  }

  const download = async () => {
    const f = await file()
    if (f) downloadBlob(f, f.name)
    else setMessage('Couldn’t make the image in this browser.')
  }

  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
  const share = async () => {
    const f = await file()
    if (!f) return setMessage('Couldn’t make the image in this browser.')
    if (!navigator.canShare?.({ files: [f] })) return downloadBlob(f, f.name)
    try {
      await navigator.share({ files: [f], title: view?.title })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage('Sharing didn’t work; use Download instead.')
    }
  }

  return (
    <section aria-label="Year in review" className="card" style={{ textAlign: 'left', marginTop: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Year in review</h3>
        {years.length > 1 && (
          <label style={{ fontSize: '0.9em' }}>
            Year{' '}
            <select value={year} onChange={(e) => setPicked(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {!view ? (
        <p style={{ color: CHART.textSecondary, margin: '6px 0 0' }}>
          A year card needs screenshots covering at least {MIN_YEAR_DAYS} days of a year. Upload one now and another in a
          month.
        </p>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            width={CARD_WIDTH}
            height={CARD_HEIGHT}
            role="img"
            aria-label={`${view.trainerName}: ${view.title}. ${view.range}. ${view.stats.map((s) => `${s.label} ${s.value}`).join(', ')}. ${view.levels}.`}
            style={{ display: 'block', width: '100%', maxWidth: 400, height: 'auto', margin: '10px 0', border: `1px solid ${CHART.grid}`, borderRadius: 8 }}
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {canShareFiles && <button onClick={share}>Share</button>}
            <button onClick={download}>Download PNG</button>
          </div>
          {message && (
            <p role="alert" style={{ margin: '6px 0 0' }}>
              {message}
            </p>
          )}
          <details style={{ marginTop: 8 }}>
            <summary>Months as a table</summary>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums', fontSize: '0.9em' }}>
                <thead>
                  <tr>
                    <th style={{ ...th, ...left }}>Month</th>
                    <th style={{ ...th, ...left }}>Covered</th>
                    {METRICS.map((m) => (
                      <th key={m} style={th}>
                        {m === 'distanceKm' ? unit : SHORT[m]}/day
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.months.map((mo) => (
                    <tr key={mo.name}>
                      <td style={{ ...td, ...left }}>{mo.name}</td>
                      <td style={{ ...td, ...left }}>{mo.covered}</td>
                      {METRICS.map((m) => (
                        <td key={m} style={td}>
                          {mo.perDay[m]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p style={{ color: CHART.textSecondary, fontSize: '0.85em', margin: '4px 0 0' }}>{view.note}</p>
          </details>
        </>
      )}
    </section>
  )
}
