import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import t2 from '../fixtures/t2.ocr.json'
import App from './App'
import { todayIso, type SnapshotData } from './snapshot'
import { addSnapshot, clearSnapshots, listSnapshots } from './storage'

const t2Snapshot: SnapshotData = {
  trainerName: 'Lilyp101',
  capturedOn: '2025-07-20',
  level: 47,
  levelXp: { current: 39774767, required: 21000000 },
  distanceKm: 12592.1,
  pokemonCaught: 66369,
  pokestopsVisited: 11779,
  totalXp: 139774767,
  startDate: '2016-07-14',
}

// Tesseract returns t2's real saved OCR words (as one block/paragraph/line; extractFields only uses boxes)
vi.mock('tesseract.js', () => ({
  PSM: { SPARSE_TEXT: '11' },
  createWorker: async () => ({
    setParameters: async () => {},
    recognize: async () => ({
      data: { text: t2.text, blocks: [{ paragraphs: [{ lines: [{ words: t2.words }] }] }] },
    }),
    terminate: async () => {},
  }),
}))

// jsdom has no canvas: stub image decoding / canvas creation
vi.mock('./ocrUtils', async (importActual) => ({
  ...(await importActual<typeof import('./ocrUtils')>()),
  loadImageData: async () => ({ data: new Uint8ClampedArray(4 * 4), width: 2, height: 2 }),
  toCanvas: () => ({}),
}))

const pickFile = (container: HTMLElement) => {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' })
  fireEvent.change(input, { target: { files: [file] } })
}

const runOcr = async (container: HTMLElement) => {
  pickFile(container)
  fireEvent.click(await screen.findByRole('button', { name: 'Run OCR' }))
}

describe('App', () => {
  beforeEach(() => clearSnapshots())

  it('shows the page title', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'PoGo Diary' })).toBeTruthy()
  })

  it('shows the selected screenshot after picking a file', async () => {
    const { container } = render(<App />)
    expect(screen.queryByAltText('Selected Pokémon GO screenshot')).toBeNull()

    pickFile(container)

    const img = (await screen.findByAltText('Selected Pokémon GO screenshot')) as HTMLImageElement
    expect(img.src).toMatch(/^data:image\/png;base64,/)
    expect(screen.getByRole('button', { name: 'Run OCR' })).toBeTruthy()
  })

  it('runs OCR and pre-fills the confirm form, with raw output tucked into a debug section', async () => {
    const { container } = render(<App />)
    await runOcr(container)

    const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
    const field = (label: string) => (within(form).getByLabelText(label) as HTMLInputElement).value
    expect(field('Trainer name')).toBe('Lilyp101')
    expect(field('Captured on')).toBe(todayIso())
    expect(field('Level')).toBe('47')
    expect(field('Level XP (optional; not shown from level 50)')).toBe('39774767')
    expect(field('Level XP needed (optional)')).toBe('21000000')
    expect(field('Distance walked (km)')).toBe('12592.1')
    expect(field('Pokémon caught')).toBe('66369')
    expect(field('PokéStops visited')).toBe('11779')
    expect(field('Total XP')).toBe('139774767')
    expect(field('Start date')).toBe('2016-07-14')

    const debug = container.querySelector('details')!
    expect(debug.open).toBe(false)
    expect(within(debug).getByText('Debug: raw OCR output')).toBeTruthy()
  })

  it('saves a snapshot, lists it under the trainer, and keeps it after a reload', async () => {
    const { container, unmount } = render(<App />)
    await runOcr(container)
    fireEvent.click(await screen.findByRole('button', { name: 'Save snapshot' }))

    expect(await screen.findByText(`Saved snapshot for Lilyp101 on ${todayIso()}.`)).toBeTruthy()
    expect(screen.queryByAltText('Selected Pokémon GO screenshot')).toBeNull()
    const group = screen.getByRole('region', { name: 'Snapshots for Lilyp101' })
    expect(within(group).getByText(todayIso())).toBeTruthy()
    expect(within(group).getByText((66369).toLocaleString())).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Dashboard' })).toBeTruthy()

    unmount()
    render(<App />)
    expect(await screen.findByRole('region', { name: 'Snapshots for Lilyp101' })).toBeTruthy()
  })

  it('blocks saving when a required value is missing', async () => {
    const { container } = render(<App />)
    await runOcr(container)
    const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
    fireEvent.change(within(form).getByLabelText('Trainer name'), { target: { value: '' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save snapshot' }))

    expect(await within(form).findByText('Required')).toBeTruthy()
    expect(await listSnapshots()).toEqual([])
  })

  it('warns (without blocking) when a total went down since the last snapshot', async () => {
    await addSnapshot({ ...t2Snapshot, capturedOn: '2025-07-01', pokemonCaught: 70000 })
    const { container } = render(<App />)
    await runOcr(container)

    const warnings = await screen.findByRole('status', { name: 'Warnings' })
    expect(within(warnings).getByText(/Pokémon caught went down since 2025-07-01/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save snapshot' }))
    await waitFor(async () => expect(await listSnapshots()).toHaveLength(2))
  })

  it('edits and deletes a saved snapshot', async () => {
    const saved = await addSnapshot({ ...t2Snapshot, capturedOn: '2025-07-20' })
    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: 'Edit snapshot from 2025-07-20' }))
    const edit = screen.getByRole('region', { name: 'Edit snapshot' })
    fireEvent.change(within(edit).getByLabelText('Pokémon caught'), { target: { value: '66,500' } })
    fireEvent.click(within(edit).getByRole('button', { name: 'Save changes' }))
    const saved66500 = await within(screen.getByRole('region', { name: 'Saved snapshots' })).findByText((66500).toLocaleString())
    expect(saved66500).toBeTruthy()
    expect(await listSnapshots()).toEqual([{ ...saved, pokemonCaught: 66500 }])

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Delete snapshot from 2025-07-20' }))
    expect(await screen.findByText('No snapshots saved yet.')).toBeTruthy()
    expect(confirm).toHaveBeenCalledWith('Delete the 2025-07-20 snapshot for Lilyp101?')
    expect(await listSnapshots()).toEqual([])
    confirm.mockRestore()
  })
})
