// uPlot plugin: marks event date ranges along the top of the plot as a thin strip in secondary ink, with the
// event's name under it where it fits. Not a full-height wash: the rate chart already uses washes for its
// best/slowest periods, and texture fills are opt-in only (dataviz skill). The data table names the events too.
import type uPlot from 'uplot'
import type { EventData } from '../events'
import { eventSpans } from '../dashboardData'
import { CHART } from './theme'

const STRIP = 4 // px (CSS)
const MIN_WIDTH = 3 // a one-day event on a long chart still shows

export const eventMarksPlugin = (events: EventData[]): uPlot.Plugin => ({
  hooks: {
    draw: [
      (u) => {
        const xMin = u.scales.x.min
        const xMax = u.scales.x.max
        if (events.length === 0 || xMin == null || xMax == null) return
        const dpr = devicePixelRatio
        const { ctx, bbox } = u
        ctx.save()
        ctx.beginPath()
        ctx.rect(bbox.left, bbox.top, bbox.width, bbox.height)
        ctx.clip()
        ctx.font = `${10 * dpr}px system-ui, -apple-system, "Segoe UI", sans-serif`
        ctx.textBaseline = 'top'
        ctx.textAlign = 'left'
        let labelEnd = -Infinity // right edge of the last label drawn, so labels never overlap
        for (const span of eventSpans(events, xMin, xMax)) {
          let x0 = u.valToPos(span.x0, 'x', true)
          let x1 = u.valToPos(span.x1, 'x', true)
          if (x1 - x0 < MIN_WIDTH * dpr) {
            const mid = (x0 + x1) / 2
            x0 = mid - (MIN_WIDTH * dpr) / 2
            x1 = mid + (MIN_WIDTH * dpr) / 2
          }
          ctx.fillStyle = CHART.textSecondary
          ctx.fillRect(x0, bbox.top, x1 - x0, STRIP * dpr)
          const labelX = Math.max(x0, bbox.left + 2 * dpr)
          const w = ctx.measureText(span.name).width
          if (labelX > labelEnd + 6 * dpr && labelX + w <= bbox.left + bbox.width) {
            ctx.fillText(span.name, labelX, bbox.top + (STRIP + 2) * dpr)
            labelEnd = labelX + w
          }
        }
        ctx.restore()
      },
    ],
  },
})
