import { useMemo } from 'react'
import uPlot from 'uplot'
import type { SnapshotData } from '../snapshot'
import { type Metric, type Interval, lifetimeRates, bestWorst } from '../stats'
import { metricInfo, cumulativeSeries, rateSeries, toChartTime, fmtCompact, fmtFull, fmtRate, fmtDate } from '../dashboardData'
import { UPlotChart, tooltipPlugin, axisStyle } from './UPlotChart'
import { eventMarksPlugin } from './eventMarks'
import { type EventData, eventsInInterval } from '../events'
import { CHART } from './theme'
import type { DistanceUnit } from '../parse'

interface Props {
  metric: Metric
  /** Already in the display unit (see inDisplayUnit) */
  snapshots: SnapshotData[]
  ivs: Interval[]
  unit: DistanceUnit
  /** Events to mark on the charts and name in the data table */
  events?: EventData[]
}

const shortDate = (iso: string) => fmtDate(iso, { month: 'short', day: 'numeric' })
const range = (iv: Interval) => `${shortDate(iv.from.capturedOn)} → ${shortDate(iv.to.capturedOn)}`

/** One metric: cumulative total over time, per-day rate per interval (best/slowest highlighted), and a data table. */
const NO_EVENTS: EventData[] = []

export function MetricCard({ metric, snapshots, ivs, unit: distanceUnit, events = NO_EVENTS }: Props) {
  const info = metricInfo(distanceUnit)[metric]
  const unit = info.unit ? ` ${info.unit}` : ''
  const latest = snapshots[snapshots.length - 1]
  const lifetimeAvg = lifetimeRates(latest).perDay[metric]
  const bw = bestWorst(ivs)[metric]
  // Highlight only when there is a real comparison (2+ intervals)
  const highlight = bw && ivs.length > 1 ? bw : null

  const cumulative = useMemo(() => {
    const s = cumulativeSeries(snapshots, metric)
    const options: Omit<uPlot.Options, 'width' | 'height'> = {
      scales: { x: { time: true } },
      legend: { show: false },
      cursor: { drag: { x: false, y: false }, points: { size: 10, width: 2, stroke: CHART.surface, fill: CHART.series } },
      series: [
        {},
        {
          label: info.label,
          stroke: CHART.series,
          width: 2,
          fill: CHART.seriesWash,
          points: { show: true, size: 8, width: 2, stroke: CHART.surface, fill: CHART.series },
        },
      ],
      axes: [axisStyle(), axisStyle((_u, vals) => vals.map((v) => fmtCompact(v, info.decimals)), 56)],
      plugins: [tooltipPlugin((i) => [`${fmtFull(s.y[i], info.decimals)}${unit}`, fmtDate(s.dates[i])]), eventMarksPlugin(events)],
    }
    return { options, data: [s.x, s.y] as uPlot.AlignedData }
  }, [snapshots, metric, info, unit, events])

  const rate = useMemo(() => {
    if (ivs.length === 0) return null
    const s = rateSeries(ivs, metric)
    const ivAt = (i: number) => ivs[Math.min(i, ivs.length - 1)]
    const band = (u: uPlot, iv: Interval, color: string) => {
      const x0 = u.valToPos(toChartTime(iv.from.capturedOn), 'x', true)
      const x1 = u.valToPos(toChartTime(iv.to.capturedOn), 'x', true)
      u.ctx.fillStyle = color
      u.ctx.fillRect(x0, u.bbox.top, x1 - x0, u.bbox.height)
    }
    const options: Omit<uPlot.Options, 'width' | 'height'> = {
      scales: { x: { time: true }, y: { range: (_u, _min, max) => [0, Math.max(max, lifetimeAvg) * 1.15 || 1] } },
      legend: { show: false },
      cursor: { drag: { x: false, y: false }, points: { show: false } },
      series: [
        {},
        { label: `${info.label} per day`, stroke: CHART.series, width: 2, paths: uPlot.paths.stepped!({ align: 1 }), points: { show: false } },
      ],
      axes: [axisStyle(), axisStyle((_u, vals) => vals.map((v) => fmtRate(v)), 56)],
      hooks: {
        // Period highlights go under the line
        drawClear: [
          (u) => {
            if (!highlight) return
            band(u, highlight.best, CHART.seriesWash)
            if (highlight.worst !== highlight.best) band(u, highlight.worst, CHART.neutralWash)
          },
        ],
        // Lifetime average: solid hairline in secondary ink, labelled at the left
        draw: [
          (u) => {
            const y = Math.round(u.valToPos(lifetimeAvg, 'y', true)) + 0.5
            const { ctx, bbox } = u
            ctx.save()
            ctx.strokeStyle = CHART.textSecondary
            ctx.lineWidth = 1 * devicePixelRatio
            ctx.beginPath()
            ctx.moveTo(bbox.left, y)
            ctx.lineTo(bbox.left + bbox.width, y)
            ctx.stroke()
            ctx.fillStyle = CHART.textSecondary
            ctx.font = `${11 * devicePixelRatio}px system-ui, -apple-system, "Segoe UI", sans-serif`
            ctx.textBaseline = 'bottom'
            ctx.textAlign = 'left' // uPlot's axis drawing can leave it right-aligned
            ctx.fillText('lifetime average', bbox.left + 4 * devicePixelRatio, y - 3 * devicePixelRatio)
            ctx.restore()
          },
        ],
      },
      plugins: [
        tooltipPlugin((i) => {
          const iv = ivAt(i)
          const ratio = iv.vsLifetime[metric]
          return [
            `${fmtRate(iv.perDay[metric])}${unit} per day`,
            `${range(iv)} (${iv.days} ${iv.days === 1 ? 'day' : 'days'})`,
            ...(ratio === null ? [] : [`${ratio.toFixed(1)}× lifetime average`]),
          ]
        }),
        eventMarksPlugin(events),
      ],
    }
    return { options, data: [s.x, s.y] as uPlot.AlignedData }
  }, [ivs, metric, info, unit, lifetimeAvg, highlight, events])

  return (
    <section aria-label={info.label} className="card" style={{ textAlign: 'left' }}>
      <h3 style={{ margin: '0 0 4px' }}>{info.label}</h3>

      <div style={{ color: CHART.textSecondary, fontSize: '0.85em' }}>Total</div>
      <UPlotChart options={cumulative.options} data={cumulative.data} height={160} ariaLabel={`${info.label} total over time`} />

      <div style={{ color: CHART.textSecondary, fontSize: '0.85em', marginTop: 12 }}>Per day, between uploads</div>
      {rate ? (
        <>
          <UPlotChart options={rate.options} data={rate.data} height={140} ariaLabel={`${info.label} per day between uploads`} />
          {highlight && (
            <p style={{ fontSize: '0.85em', margin: '6px 0 0', display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
              <span>
                <Swatch color={CHART.seriesWash} /> Best: {fmtRate(highlight.best.perDay[metric])}
                {unit}/day, {range(highlight.best)}
              </span>
              {highlight.worst !== highlight.best && (
                <span>
                  <Swatch color={CHART.neutralWash} /> Slowest: {fmtRate(highlight.worst.perDay[metric])}
                  {unit}/day, {range(highlight.worst)}
                </span>
              )}
            </p>
          )}
        </>
      ) : (
        <p style={{ color: CHART.textSecondary, fontSize: '0.85em', margin: '4px 0' }}>
          Save another snapshot on a later day to see your pace between uploads.
        </p>
      )}

      <details style={{ marginTop: 8, fontSize: '0.85em' }}>
        <summary>Data table</summary>
        <table style={{ borderCollapse: 'collapse', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
          <thead>
            <tr>
              <th style={th}>Captured on</th>
              <th style={th}>Total</th>
              <th style={th}>Change</th>
              <th style={th}>Per day</th>
              <th style={th}>× average</th>
              {events.length > 0 && <th style={{ ...th, textAlign: 'left' }}>Events</th>}
            </tr>
          </thead>
          <tbody>
            {snapshots.map((s, i) => {
              const iv = i > 0 ? ivs[i - 1] : null
              const ratio = iv?.vsLifetime[metric]
              return (
                <tr key={s.capturedOn}>
                  <td style={{ ...td, textAlign: 'left' }}>{s.capturedOn}</td>
                  <td style={td}>{fmtFull(s[metric], info.decimals)}</td>
                  <td style={td}>{iv ? fmtFull(iv.delta[metric], info.decimals) : '—'}</td>
                  <td style={td}>{iv ? fmtRate(iv.perDay[metric]) : '—'}</td>
                  <td style={td}>{ratio === null || ratio === undefined ? '—' : `${ratio.toFixed(1)}×`}</td>
                  {events.length > 0 && (
                    <td style={{ ...td, textAlign: 'left' }}>{iv ? eventsInInterval(iv, events).map((e) => e.name).join(', ') : ''}</td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </details>
    </section>
  )
}

const th = { padding: '2px 8px', textAlign: 'right' as const, fontWeight: 600 }
const td = { padding: '2px 8px', textAlign: 'right' as const }

const Swatch = ({ color }: { color: string }) => (
  <span
    aria-hidden
    style={{ display: 'inline-block', width: 12, height: 12, background: color, border: `1px solid ${CHART.axis}`, verticalAlign: '-1px', borderRadius: 2 }}
  />
)
