import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import uPlot from 'uplot'
import type { SnapshotData } from './snapshot'
import { Dashboard } from './Dashboard'
import { fmtDate, toChartTime } from './dashboardData'

// uplot is replaced by a recording stand-in in test-setup.ts
const plots = () => (uPlot as unknown as { instances: { opts: any; data: any }[] }).instances

const base: SnapshotData = {
  trainerName: 'Ash',
  capturedOn: '2026-01-01',
  level: 45,
  levelXp: { current: 4_000_000, required: 15_500_000 },
  distanceKm: 1000,
  pokemonCaught: 10_000,
  pokestopsVisited: 5_000,
  totalXp: 50_000_000,
  startDate: '2025-01-01',
}
const snap = (over: Partial<SnapshotData>): SnapshotData => ({ ...base, ...over })
const ash = [
  base,
  snap({ capturedOn: '2026-01-08', distanceKm: 1035, pokemonCaught: 10_700, pokestopsVisited: 5_140, totalXp: 51_400_000, levelXp: { current: 5_400_000, required: 15_500_000 } }),
  snap({ capturedOn: '2026-01-11', distanceKm: 1041, pokemonCaught: 10_730, pokestopsVisited: 5_170, totalXp: 51_430_000, levelXp: { current: 5_430_000, required: 15_500_000 } }),
]

describe('Dashboard', () => {
  beforeEach(() => {
    plots().length = 0
  })

  it('renders nothing without snapshots', () => {
    const { container } = render(<Dashboard snapshots={[]} />)
    expect(container.innerHTML).toBe('')
  })

  it('5.1 stat tiles: totals and lifetime per-day', () => {
    render(<Dashboard snapshots={ash} />)
    const caught = screen.getByRole('group', { name: 'Pokémon caught' })
    expect(within(caught).getByText((10_730).toLocaleString())).toBeTruthy()
    expect(within(caught).getByText(`29 per day since ${fmtDate('2025-01-01')}`)).toBeTruthy() // 10,730 / 375 days ≈ 28.6
  })

  it('5.2 since last upload card', () => {
    render(<Dashboard snapshots={ash} />)
    const card = screen.getByRole('group', { name: 'Since last upload' })
    expect(within(card).getByText('+30 catches in 3 days')).toBeTruthy()
    expect(within(card).getByText(`+6 km in 3 days`)).toBeTruthy()
    expect(card.textContent).toContain('× your average')
  })

  it('next-level estimate from the latest interval', () => {
    render(<Dashboard snapshots={ash} />)
    // 10,070,000 XP left at 10,000 XP/day → 1,007 days
    expect(screen.getByLabelText('Next level').textContent).toContain('about 1007 days')
  })

  it('5.3 / 5.4 one cumulative and one rate chart per metric, fed the right data', () => {
    render(<Dashboard snapshots={ash} />)
    expect(plots()).toHaveLength(8)
    const caughtTotal = plots().find((p) => p.opts.series[1].label === 'Pokémon caught')!
    expect(caughtTotal.data).toEqual([ash.map((s) => toChartTime(s.capturedOn)), [10_000, 10_700, 10_730]])
    const caughtRate = plots().find((p) => p.opts.series[1].label === 'Pokémon caught per day')!
    expect(caughtRate.data[1]).toEqual([100, 10, 10])
  })

  it('5.4 best / slowest periods are named (not colour alone)', () => {
    render(<Dashboard snapshots={ash} />)
    const card = screen.getByRole('region', { name: 'Pokémon caught' })
    expect(card.textContent).toContain('Best: 100/day')
    expect(card.textContent).toContain('Slowest: 10/day')
  })

  it('every chart has a data table twin', () => {
    render(<Dashboard snapshots={ash} />)
    const card = screen.getByRole('region', { name: 'Total XP' })
    const table = within(card).getByRole('table')
    expect(within(table).getAllByRole('row')).toHaveLength(4) // header + 3 uploads
    expect(within(table).getByText((1_400_000).toLocaleString())).toBeTruthy()
  })

  it('one upload: tiles but no since-last card or rate charts yet', () => {
    render(<Dashboard snapshots={[base]} />)
    expect(screen.queryByRole('group', { name: 'Since last upload' })).toBeNull()
    expect(screen.getAllByText('Save another snapshot on a later day to see your pace between uploads.')).toHaveLength(4)
    expect(plots()).toHaveLength(4)
  })

  it('5.5 trainer switcher appears with 2+ trainers; defaults to the most recently updated', () => {
    const alt = snap({ trainerName: 'AltAccount', capturedOn: '2026-02-01', level: 30, pokemonCaught: 1234 })
    render(<Dashboard snapshots={[...ash, alt]} />)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('AltAccount')
    fireEvent.change(screen.getByLabelText('Trainer'), { target: { value: 'ash' } })
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Ash')
    expect(within(screen.getByRole('group', { name: 'Pokémon caught' })).getByText((10_730).toLocaleString())).toBeTruthy()
  })

  it('no switcher with one trainer', () => {
    render(<Dashboard snapshots={ash} />)
    expect(screen.queryByLabelText('Trainer')).toBeNull()
  })

  it('5.6 explains that rates are averaged over each gap', () => {
    render(<Dashboard snapshots={ash} />)
    expect(screen.getByText(/Rates are averaged over each gap between uploads/)).toBeTruthy()
  })

  it('10c.3 busy days card: first vs last upload of a day with 2+ uploads', () => {
    const morning = snap({ capturedOn: '2026-01-11', capturedTime: '08:00', pokemonCaught: 10_730, totalXp: 51_430_000 })
    const evening = snap({ capturedOn: '2026-01-11', capturedTime: '20:00', pokemonCaught: 11_090, totalXp: 52_030_000 })
    render(<Dashboard snapshots={[...ash.slice(0, 2), morning, evening]} />)
    const card = screen.getByRole('group', { name: 'Busy days' })
    expect(card.textContent).toContain('08:00 → 20:00 (12 h) · 2 uploads')
    expect(within(card).getByText('+360 catches · 30/hour')).toBeTruthy()
  })

  it('no busy days card with one upload per day', () => {
    render(<Dashboard snapshots={ash} />)
    expect(screen.queryByRole('group', { name: 'Busy days' })).toBeNull()
  })

  it('11 year in review: needs 30 days of a year', () => {
    render(<Dashboard snapshots={ash} />) // Jan 1–11 only
    const section = screen.getByRole('region', { name: 'Year in review' })
    expect(section.textContent).toContain('at least 30 days')
    expect(within(section).queryByRole('img')).toBeNull()
  })

  it('11 year in review: card for the newest year, year picker, table of months', () => {
    const years = [
      snap({ capturedOn: '2025-03-01', totalXp: 40_000_000, pokemonCaught: 8_000 }),
      snap({ capturedOn: '2025-12-30', totalXp: 49_000_000, pokemonCaught: 9_900 }),
      ...ash,
      snap({ capturedOn: '2026-03-01', distanceKm: 1100, pokemonCaught: 11_500, pokestopsVisited: 5_500, totalXp: 55_000_000, level: 46 }),
    ]
    render(<Dashboard snapshots={years} />)
    const section = screen.getByRole('region', { name: 'Year in review' })
    const card = within(section).getByRole('img')
    expect(card.getAttribute('aria-label')).toContain('2026')
    expect(card.getAttribute('aria-label')).toContain('Level 45 → 46')
    expect(within(section).getByRole('button', { name: 'Download PNG' })).toBeTruthy()
    const picker = within(section).getByLabelText('Year') as HTMLSelectElement
    expect([...picker.options].map((o) => o.value)).toEqual(['2026', '2025'])
    fireEvent.change(picker, { target: { value: '2025' } })
    expect(within(section).getByRole('img').getAttribute('aria-label')).toContain('2025 in review')
    const rows = within(section).getAllByRole('row')
    expect(rows.length).toBeGreaterThan(1)
    expect(rows[1].textContent).toContain(fmtDate('2025-03-01', { month: 'long' }))
  })
})
