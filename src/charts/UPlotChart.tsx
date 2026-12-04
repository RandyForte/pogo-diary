import { useEffect, useRef } from 'react'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import { CHART } from './theme'

interface Props {
  /** Options without width/height; width follows the container */
  options: Omit<uPlot.Options, 'width' | 'height'>
  data: uPlot.AlignedData
  height: number
  /** Accessible description; the data table next to the chart carries the values */
  ariaLabel: string
}

/** Thin React wrapper: (re)creates the plot when options/data change, resizes with its container. */
export function UPlotChart({ options, data, height, ariaLabel }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const plot = new uPlot({ ...options, width: el.clientWidth || 300, height }, data, el)
    const ro = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height }))
    ro.observe(el)
    return () => {
      ro.disconnect()
      plot.destroy()
    }
  }, [options, data, height])

  return <div ref={ref} role="img" aria-label={ariaLabel} style={{ width: '100%', position: 'relative' }} />
}

/**
 * Tooltip: one box that follows the cursor's snapped data point. `lines(idx)` returns
 * [value, label...]; the value is shown strong. Text goes in via textContent (labels are user data).
 */
export const tooltipPlugin = (lines: (idx: number) => string[] | null): uPlot.Plugin => {
  let box: HTMLDivElement
  return {
    hooks: {
      init: (u) => {
        box = document.createElement('div')
        Object.assign(box.style, {
          position: 'absolute',
          pointerEvents: 'none',
          display: 'none',
          background: CHART.surface,
          color: CHART.textPrimary,
          border: '1px solid rgba(11,11,11,0.10)',
          borderRadius: '6px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
          padding: '6px 8px',
          font: CHART.font,
          whiteSpace: 'nowrap',
          zIndex: '10',
        })
        u.over.appendChild(box)
      },
      setCursor: (u) => {
        const idx = u.cursor.idx
        const content = idx === null || idx === undefined ? null : lines(idx)
        if (!content) {
          box.style.display = 'none'
          return
        }
        box.replaceChildren(
          ...content.map((text, i) => {
            const line = document.createElement('div')
            line.textContent = text
            if (i === 0) line.style.fontWeight = '600'
            else line.style.color = CHART.textSecondary
            return line
          }),
        )
        box.style.display = 'block'
        const x = u.valToPos(u.data[0][idx!], 'x')
        const flip = x > u.over.clientWidth / 2
        box.style.left = flip ? '' : `${x + 12}px`
        box.style.right = flip ? `${u.over.clientWidth - x + 12}px` : ''
        box.style.top = '4px'
      },
    },
  }
}

/** Shared axis/grid styling: hairline, solid, recessive */
export const axisStyle = (values?: uPlot.Axis['values'], size?: number): uPlot.Axis => ({
  stroke: CHART.textSecondary,
  font: CHART.font,
  grid: { stroke: CHART.grid, width: 1 },
  ticks: { stroke: CHART.axis, width: 1, size: 4 },
  ...(values ? { values } : {}),
  ...(size ? { size } : {}),
})
