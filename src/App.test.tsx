import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import t2 from '../fixtures/t2.ocr.json'
import App from './App'
import { todayIso, type SnapshotData } from './snapshot'
import { addSnapshot, clearSnapshots, listSnapshots, addGoal, clearGoals, listGoals, addEvent, clearEvents, listEvents } from './storage'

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

const png = (name = 'shot.png') => new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' })

const pickFile = (container: HTMLElement, files: File[] = [png()]) => {
  const input = container.querySelector('input[type="file"][multiple]') as HTMLInputElement
  fireEvent.change(input, { target: { files } })
}

/** Add a screenshot; OCR starts on its own */
const runOcr = async (container: HTMLElement) => {
  pickFile(container)
  await screen.findByRole('region', { name: 'Confirm snapshot' })
}

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear()
    // Most tests walk through the confirm form; the auto-save tests turn it back on
    localStorage.setItem('pogo-diary-settings', JSON.stringify({ autoSave: false }))
    await clearSnapshots()
    await clearGoals()
    await clearEvents()
  })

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
    // OCR runs without a button press
    expect(await screen.findByRole('region', { name: 'Confirm snapshot' })).toBeTruthy()
  })

  describe('captured-on date from the screenshot (10b.1)', () => {
    it('pre-fills the date from the file name and says so', async () => {
      const { container } = render(<App />)
      pickFile(container, [png('Screenshot_20250720-101530.png')])
      const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
      expect((within(form).getByLabelText('Captured on (from the file name)') as HTMLInputElement).value).toBe('2025-07-20')
    })

    it("falls back to the file's own date when it's before today", async () => {
      const { container } = render(<App />)
      const old = new File([new Uint8Array([137, 80, 78, 71])], 'IMG_0042.png', { type: 'image/png', lastModified: new Date(2024, 4, 6, 12).getTime() })
      pickFile(container, [old])
      const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
      expect((within(form).getByLabelText("Captured on (from the file's date, check it)") as HTMLInputElement).value).toBe('2024-05-06')
    })

    it('saves two old screenshots on their own days', async () => {
      const { container } = render(<App />)
      pickFile(container, [png('Screenshot_20250701-090000.png'), png('Screenshot_20250720-090000.png')])
      const saveAndCheck = async (date: string, after: string) => {
        const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
        await waitFor(() => expect((within(form).getByLabelText(/^Captured on/) as HTMLInputElement).value).toBe(date))
        fireEvent.click(within(form).getByRole('button', { name: 'Save snapshot' }))
        await screen.findByText(after)
      }
      await saveAndCheck('2025-07-01', 'Saved snapshot for Lilyp101 on 2025-07-01 at 09:00. 1 more screenshot to check.')
      await saveAndCheck('2025-07-20', 'Saved snapshot for Lilyp101 on 2025-07-20 at 09:00.')
      await waitFor(async () => expect((await listSnapshots()).map((s) => s.capturedOn).sort()).toEqual(['2025-07-01', '2025-07-20']))
    })
  })

  describe('auto-save (10d)', () => {
    const autoSaveOn = () => localStorage.setItem('pogo-diary-settings', JSON.stringify({ autoSave: true }))

    it('a clean reading saves without the form; Undo removes it', async () => {
      autoSaveOn()
      const { container } = render(<App />)
      pickFile(container, [png('Screenshot_20250720-081000.png')])
      const banner = await screen.findByRole('status', { name: 'Saved automatically' })
      expect(banner.textContent).toContain('Lilyp101 · 2025-07-20 08:10')
      expect(screen.queryByRole('region', { name: 'Confirm snapshot' })).toBeNull()
      expect(await listSnapshots()).toHaveLength(1)

      fireEvent.click(within(banner).getByRole('button', { name: 'Undo auto-saved snapshot from 2025-07-20 08:10' }))
      await waitFor(async () => expect(await listSnapshots()).toEqual([]))
      expect(screen.queryByRole('status', { name: 'Saved automatically' })).toBeNull()
    })

    it('Edit opens the saved snapshot in the edit form', async () => {
      autoSaveOn()
      const { container } = render(<App />)
      pickFile(container, [png('Screenshot_20250720-081000.png')])
      const banner = await screen.findByRole('status', { name: 'Saved automatically' })
      fireEvent.click(within(banner).getByRole('button', { name: /^Edit auto-saved/ }))
      const edit = await screen.findByRole('region', { name: 'Edit snapshot' })
      expect((within(edit).getByLabelText(/^Time/) as HTMLInputElement).value).toBe('08:10')
    })

    it('anything unusual waits for a check, saying why; clean ones in the same batch still save', async () => {
      await addSnapshot({ ...t2Snapshot, capturedOn: '2025-07-13', capturedTime: '09:00' })
      autoSaveOn()
      const { container } = render(<App />)
      await screen.findByRole('region', { name: 'Snapshots for Lilyp101' })
      // Same day and time as the saved one → duplicate warning; the second is clean
      pickFile(container, [png('Screenshot_20250713-090000.png'), png('Screenshot_20250720-090000.png')])
      const note = await screen.findByRole('note', { name: 'Why it needs a check' })
      expect(note.textContent).toContain('There is already a snapshot for Lilyp101 on 2025-07-13 at 09:00.')
      fireEvent.click(within(screen.getByRole('region', { name: 'Confirm snapshot' })).getByRole('button', { name: 'Skip' }))
      const banner = await screen.findByRole('status', { name: 'Saved automatically' })
      expect(banner.textContent).toContain('2025-07-20 09:00')
      expect((await listSnapshots()).map((s) => s.capturedOn).sort()).toEqual(['2025-07-13', '2025-07-20'])
    })

    it('can be turned off in settings', async () => {
      autoSaveOn()
      const { container } = render(<App />)
      fireEvent.click(screen.getByLabelText(/Save screenshots automatically/))
      await runOcr(container)
      expect(screen.queryByRole('note', { name: 'Why it needs a check' })).toBeNull()
      expect(await listSnapshots()).toEqual([])
    })
  })

  describe('busy days and trainer name (10c)', () => {
    it('pre-fills the time with the date, and saves a morning and an evening upload of one day without a duplicate warning', async () => {
      const { container } = render(<App />)
      pickFile(container, [png('Screenshot_20250720-081000.png'), png('Screenshot_20250720-214000.png')])
      let form = await screen.findByRole('region', { name: 'Confirm snapshot' })
      expect((within(form).getByLabelText('Time (from the file name)') as HTMLInputElement).value).toBe('08:10')
      fireEvent.click(within(form).getByRole('button', { name: 'Save snapshot' }))
      await screen.findByText('Saved snapshot for Lilyp101 on 2025-07-20 at 08:10. 1 more screenshot to check.')

      form = await screen.findByRole('region', { name: 'Confirm snapshot' })
      await waitFor(() => expect((within(form).getByLabelText(/^Time/) as HTMLInputElement).value).toBe('21:40'))
      expect(within(form).queryByText(/There is already a snapshot/)).toBeNull()
      fireEvent.click(within(form).getByRole('button', { name: 'Save snapshot' }))
      await screen.findByText('Saved snapshot for Lilyp101 on 2025-07-20 at 21:40.')
      expect((await listSnapshots()).map((s) => s.capturedTime).sort()).toEqual(['08:10', '21:40'])
      expect(screen.getByRole('button', { name: 'Edit snapshot from 2025-07-20 21:40' })).toBeTruthy()
    })

    it('a name OCR read differently from a saved trainer becomes the saved spelling', async () => {
      await addSnapshot({ ...t2Snapshot, trainerName: 'LILYP101', capturedOn: '2025-07-01' })
      const { container } = render(<App />)
      await screen.findByRole('region', { name: 'Snapshots for LILYP101' })
      await runOcr(container)
      const form = screen.getByRole('region', { name: 'Confirm snapshot' })
      const name = within(form).getByLabelText(/^Trainer name/) as HTMLInputElement
      expect(name.value).toBe('LILYP101')
      expect(within(form).getByText(/matched to your saved trainer; read as “Lilyp101”/)).toBeTruthy()
      expect(name.getAttribute('list')).toBeTruthy() // saved names offered as suggestions
    })
  })

  describe('adding screenshots (7.1)', () => {
    it('queues several screenshots and confirms them one at a time', async () => {
      const { container } = render(<App />)
      pickFile(container, [png('a.png'), png('b.png'), png('c.png')])

      expect(await screen.findByRole('heading', { name: /^Check screenshot\s*\(1 of 3\)$/ })).toBeTruthy()
      expect(within(screen.getByRole('list', { name: 'Up next' })).getAllByRole('listitem')).toHaveLength(2)

      // Save the first, skip the second, save the third
      const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
      fireEvent.click(within(form).getByRole('button', { name: 'Save snapshot' }))
      expect(await screen.findByText(`Saved snapshot for Lilyp101 on ${todayIso()}. 2 more screenshots to check.`)).toBeTruthy()
      expect(await screen.findByRole('heading', { name: /^Check screenshot\s*\(1 of 2\)$/ })).toBeTruthy()

      const second = await screen.findByRole('region', { name: 'Confirm snapshot' })
      fireEvent.click(within(second).getByRole('button', { name: 'Skip' }))
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Check screenshot' })).toBeTruthy())

      const third = await screen.findByRole('region', { name: 'Confirm snapshot' })
      fireEvent.change(within(third).getByLabelText(/^Captured on/), { target: { value: '2025-07-01' } })
      fireEvent.click(within(third).getByRole('button', { name: 'Save snapshot' }))
      expect(await screen.findByText('Saved snapshot for Lilyp101 on 2025-07-01.')).toBeTruthy()
      expect(screen.queryByRole('region', { name: 'Screenshot to check' })).toBeNull()
      expect(await listSnapshots()).toHaveLength(2)
    })

    it('ignores non-image files and says so', async () => {
      const { container } = render(<App />)
      pickFile(container, [new File(['hi'], 'notes.txt', { type: 'text/plain' })])
      expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Those files are not images. Add screenshots (PNG or JPEG).')
    })

    it('adds a pasted screenshot', async () => {
      render(<App />)
      const paste = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown }
      paste.clipboardData = { files: [png()] }
      window.dispatchEvent(paste)
      expect(await screen.findByRole('region', { name: 'Confirm snapshot' })).toBeTruthy()
      expect(paste.defaultPrevented).toBe(true)
    })

    it('leaves ordinary text pastes alone', () => {
      render(<App />)
      const paste = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown }
      paste.clipboardData = { files: [] }
      window.dispatchEvent(paste)
      expect(paste.defaultPrevented).toBe(false)
      expect(screen.queryByRole('region', { name: 'Screenshot to check' })).toBeNull()
    })

    it('adds dropped screenshots, with an overlay while dragging', async () => {
      const { container } = render(<App />)
      const app = container.querySelector('.app')!
      const dataTransfer = { types: ['Files'], files: [png('a.png'), png('b.png')] }
      fireEvent.dragEnter(app, { dataTransfer })
      expect(screen.getByText('Drop screenshots to add them')).toBeTruthy()
      fireEvent.drop(app, { dataTransfer })
      expect(screen.queryByText('Drop screenshots to add them')).toBeNull()
      expect(await screen.findByRole('heading', { name: /^Check screenshot\s*\(1 of 2\)$/ })).toBeTruthy()
    })
  })

  it('shows the unofficial fan tool disclaimer (7.4)', () => {
    render(<App />)
    const footer = screen.getByRole('contentinfo')
    expect(footer.textContent).toContain('unofficial fan tool')
    expect(footer.textContent).toContain('Niantic, Scopely, Nintendo, The Pokémon Company or Game Freak')
  })

  it('runs OCR and pre-fills the confirm form, with raw output tucked into a debug section', async () => {
    const { container } = render(<App />)
    await runOcr(container)

    const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
    const field = (label: string) => (within(form).getByLabelText(label) as HTMLInputElement).value
    expect(field('Trainer name')).toBe('Lilyp101')
    expect(field('Captured on (today: no date found in the screenshot)')).toBe(todayIso())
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

  describe('settings & data (Phase 6)', () => {
    const panel = () => screen.getByRole('region', { name: 'Settings and data' })

    it('exports every snapshot as a backup file', async () => {
      await addSnapshot(t2Snapshot)
      render(<App />)
      await screen.findByRole('region', { name: 'Snapshots for Lilyp101' })

      let blob: Blob | undefined
      const create = vi.fn((b: Blob) => ((blob = b), 'blob:fake'))
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() })
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

      fireEvent.click(within(panel()).getByRole('button', { name: 'Export backup' }))
      expect(click).toHaveBeenCalled()
      const backup = JSON.parse(await blob!.text())
      expect(backup).toMatchObject({ app: 'pogo-diary', version: 3, snapshots: [{ ...t2Snapshot }], goals: [], events: [] })
      expect(within(panel()).getByText('Exported 1 snapshot.')).toBeTruthy()
      click.mockRestore()
    })

    it('imports a backup, skipping duplicates and unreadable records', async () => {
      const existing = await addSnapshot(t2Snapshot)
      render(<App />)
      await screen.findByRole('region', { name: 'Snapshots for Lilyp101' })

      const fresh = { ...t2Snapshot, id: 'new-1', createdAt: '2025-07-28T00:00:00.000Z', capturedOn: '2025-07-27', totalXp: 140_000_000 }
      const text = JSON.stringify({ app: 'pogo-diary', version: 1, snapshots: [existing, fresh, { id: 'junk' }] })
      fireEvent.change(within(panel()).getByLabelText('Backup file'), {
        target: { files: [new File([text], 'backup.json', { type: 'application/json' })] },
      })

      expect(await within(panel()).findByText('Imported 1 snapshot, skipped 1 already in your diary, skipped 1 unreadable.')).toBeTruthy()
      expect(await within(screen.getByRole('region', { name: 'Saved snapshots' })).findByText('2025-07-27')).toBeTruthy()
      expect(await listSnapshots()).toHaveLength(2)
    })

    it('exports and imports goals (backup version 2)', async () => {
      await addSnapshot(t2Snapshot)
      const goal = await addGoal({ trainerName: 'Lilyp101', metric: 'pokemonCaught', target: 70_000, targetDate: '2027-12-31', createdOn: '2025-07-20' })
      render(<App />)
      await screen.findByRole('region', { name: 'Goals' })

      let blob: Blob | undefined
      Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), 'blob:fake'), revokeObjectURL: vi.fn() })
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
      fireEvent.click(within(panel()).getByRole('button', { name: 'Export backup' }))
      expect(JSON.parse(await blob!.text()).goals).toEqual([goal])
      expect(within(panel()).getByText('Exported 1 snapshot and 1 goal.')).toBeTruthy()
      click.mockRestore()

      const other = { ...goal, id: 'g-new', metric: 'distanceKm', target: 15_000 }
      const text = JSON.stringify({ app: 'pogo-diary', version: 2, snapshots: [], goals: [goal, other] })
      fireEvent.change(within(panel()).getByLabelText('Backup file'), {
        target: { files: [new File([text], 'backup.json', { type: 'application/json' })] },
      })
      expect(await within(panel()).findByText('Imported 0 snapshots and 1 goal, skipped 1 already in your diary.')).toBeTruthy()
      expect(await screen.findByRole('group', { name: /^Distance walked: 15,000 km by/ })).toBeTruthy()
      expect(await listGoals()).toHaveLength(2)
    })

    it('rejects a file that is not a backup', async () => {
      render(<App />)
      fireEvent.change(within(panel()).getByLabelText('Backup file'), {
        target: { files: [new File(['{"hello":1}'], 'x.json')] },
      })
      expect(await within(panel()).findByRole('alert')).toHaveProperty('textContent', 'This is not a PoGo Diary backup file.')
    })

    it('deletes all data after confirming', async () => {
      await addSnapshot(t2Snapshot)
      render(<App />)
      await screen.findByRole('region', { name: 'Snapshots for Lilyp101' })
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
      fireEvent.click(within(panel()).getByRole('button', { name: 'Delete all data' }))
      expect(await screen.findByText('No snapshots saved yet.')).toBeTruthy()
      expect(screen.queryByRole('region', { name: 'Dashboard' })).toBeNull()
      expect(await listSnapshots()).toEqual([])
      expect(await listGoals()).toEqual([])
      confirm.mockRestore()
    })

    it('distance unit: miles everywhere it is shown, stored in km, remembered after reload', async () => {
      await addSnapshot({ ...t2Snapshot, distanceKm: 1609.344 })
      const { unmount } = render(<App />)
      await screen.findByRole('region', { name: 'Snapshots for Lilyp101' })
      fireEvent.change(within(panel()).getByLabelText('Distance unit'), { target: { value: 'mi' } })

      const list = screen.getByRole('region', { name: 'Saved snapshots' })
      expect(within(list).getByText('Distance (mi)')).toBeTruthy()
      expect(within(list).getByText((1000).toLocaleString())).toBeTruthy()
      const tile = screen.getByRole('group', { name: 'Distance walked' })
      expect(tile.textContent).toContain(`${(1000).toLocaleString()} mi`)

      unmount()
      render(<App />)
      fireEvent.click(await screen.findByRole('button', { name: 'Edit snapshot from 2025-07-20' }))
      const edit = screen.getByRole('region', { name: 'Edit snapshot' })
      expect((within(edit).getByLabelText('Distance walked (mi)') as HTMLInputElement).value).toBe('1000')
      expect((await listSnapshots())[0].distanceKm).toBe(1609.344)
    })

    it('date format setting changes how the screenshot date is read', async () => {
      const { container } = render(<App />)
      fireEvent.change(within(panel()).getByLabelText('Screenshot date format', { exact: false }), { target: { value: 'DMY' } })
      await runOcr(container)
      const form = await screen.findByRole('region', { name: 'Confirm snapshot' })
      // t2 shows 7/14/2016: read day-first, month 14 is impossible, so it is left blank for the user
      expect((within(form).getByLabelText('Start date') as HTMLInputElement).value).toBe('')
    })
  })

  describe('goals (Phase 8)', () => {
    const goals = () => screen.getByRole('region', { name: 'Goals' })

    it('adds, edits and deletes a goal for the shown trainer', async () => {
      await addSnapshot(t2Snapshot)
      render(<App />)
      await screen.findByRole('region', { name: 'Goals' })
      expect(within(goals()).getByText(/No goals yet/)).toBeTruthy()

      fireEvent.click(within(goals()).getByRole('button', { name: 'Add goal' }))
      const form = within(goals()).getByRole('form', { name: 'Add goal' })
      expect(within(form).getByText(/now 66,369/)).toBeTruthy()
      fireEvent.click(within(form).getByRole('button', { name: 'Add goal' }))
      expect(await within(form).findAllByText('Required')).toHaveLength(2) // nothing saved yet

      fireEvent.change(within(form).getByLabelText(/^Target/), { target: { value: '70,000' } })
      fireEvent.change(within(form).getByLabelText('By'), { target: { value: '2027-12-31' } })
      fireEvent.click(within(form).getByRole('button', { name: 'Add goal' }))

      const card = await screen.findByRole('group', { name: /^Pokémon caught: 70,000 by/ })
      expect(card.textContent).toMatch(/Need [\d.,]+\/day · doing [\d.,]+\/day \(lifetime average\)/)
      expect(within(card).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0')
      const [saved] = await listGoals()
      expect(saved).toMatchObject({ trainerName: 'Lilyp101', metric: 'pokemonCaught', target: 70_000, targetDate: '2027-12-31', createdOn: todayIso() })

      fireEvent.click(within(card).getByRole('button', { name: /^Edit goal/ }))
      const edit = within(goals()).getByRole('form', { name: 'Save goal' })
      expect((within(edit).getByLabelText(/^Target/) as HTMLInputElement).value).toBe('70000')
      fireEvent.change(within(edit).getByLabelText(/^Target/), { target: { value: '80000' } })
      fireEvent.click(within(edit).getByRole('button', { name: 'Save goal' }))
      const edited = await screen.findByRole('group', { name: /^Pokémon caught: 80,000 by/ })
      expect(await listGoals()).toEqual([{ ...saved, target: 80_000 }])

      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
      fireEvent.click(within(edited).getByRole('button', { name: /^Delete goal/ }))
      expect(await within(goals()).findByText(/No goals yet/)).toBeTruthy()
      expect(await listGoals()).toEqual([])
      confirm.mockRestore()
    })

    it('distance goals are entered and shown in the chosen unit, stored in km', async () => {
      await addSnapshot(t2Snapshot)
      render(<App />)
      fireEvent.change(within(screen.getByRole('region', { name: 'Settings and data' })).getByLabelText('Distance unit'), {
        target: { value: 'mi' },
      })
      fireEvent.click(within(await screen.findByRole('region', { name: 'Goals' })).getByRole('button', { name: 'Add goal' }))
      const form = within(goals()).getByRole('form', { name: 'Add goal' })
      fireEvent.change(within(form).getByLabelText('Stat'), { target: { value: 'distanceKm' } })
      fireEvent.change(within(form).getByLabelText(/^Target \(mi\)/), { target: { value: '10,000' } })
      fireEvent.change(within(form).getByLabelText('By'), { target: { value: '2030-01-01' } })
      fireEvent.click(within(form).getByRole('button', { name: 'Add goal' }))
      expect(await screen.findByRole('group', { name: /^Distance walked: 10,000 mi by/ })).toBeTruthy()
      expect((await listGoals())[0].target).toBeCloseTo(16_093.44)
    })

    it('level goal: pick Level, see its total XP, saved as an XP goal with the level', async () => {
      await addSnapshot(t2Snapshot)
      render(<App />)
      fireEvent.click(within(await screen.findByRole('region', { name: 'Goals' })).getByRole('button', { name: 'Add goal' }))
      const form = within(goals()).getByRole('form', { name: 'Add goal' })
      fireEvent.change(within(form).getByLabelText('Stat'), { target: { value: 'level' } })
      fireEvent.change(within(form).getByLabelText(/^Target level/), { target: { value: '75' } })
      expect(within(form).getByText('= 133,353,000 total XP, plus its Level-Up Research')).toBeTruthy()
      fireEvent.change(within(form).getByLabelText('By'), { target: { value: '2030-01-01' } })
      fireEvent.click(within(form).getByRole('button', { name: 'Add goal' }))
      const card = await screen.findByRole('group', { name: /^Level 75 by/ })
      // t2 is level 47 on the old curve with 139.8M XP: the XP is there, the level isn't
      expect(card.textContent).toContain("XP reachedFinish level 75's Level-Up Research to reach it.")
      expect((await listGoals())[0]).toMatchObject({ metric: 'totalXp', target: 133_353_000, level: 75 })
    })

    it('shows only the selected trainer’s goals', async () => {
      await addSnapshot(t2Snapshot)
      await addSnapshot({ ...t2Snapshot, trainerName: 'Misty', capturedOn: '2025-07-01' })
      await addGoal({ trainerName: 'misty', metric: 'totalXp', target: 200_000_000, targetDate: '2027-01-01', createdOn: '2025-07-01' })
      render(<App />)
      // Lilyp101 is the most recently updated, so shown first
      expect(await within(await screen.findByRole('region', { name: 'Goals' })).findByText(/No goals yet/)).toBeTruthy()
      fireEvent.change(screen.getByLabelText('Trainer'), { target: { value: 'misty' } })
      expect(await screen.findByRole('group', { name: /^Total XP: 200,000,000 XP by/ })).toBeTruthy()
    })
  })

  describe('reminders (Phase 9)', () => {
    it('nudges when the shown trainer’s latest upload is a week old or more', async () => {
      await addSnapshot(t2Snapshot) // 2025-07-20
      const { unmount } = render(<App />)
      expect((await screen.findByRole('note', { name: 'Upload reminder' })).textContent).toMatch(/^Last upload \d+ days ago/)
      unmount()
      await clearSnapshots()
      await addSnapshot({ ...t2Snapshot, capturedOn: todayIso() })
      render(<App />)
      await screen.findByRole('region', { name: 'Dashboard' })
      expect(screen.queryByRole('note', { name: 'Upload reminder' })).toBeNull()
    })

    it('downloads a weekly calendar reminder for the chosen day and time', async () => {
      render(<App />)
      const panel = screen.getByRole('region', { name: 'Settings and data' })
      let blob: Blob | undefined
      Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), 'blob:fake'), revokeObjectURL: vi.fn() })
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

      fireEvent.change(within(panel).getByLabelText('Day'), { target: { value: '3' } })
      fireEvent.change(within(panel).getByLabelText('Time'), { target: { value: '08:15' } })
      fireEvent.click(within(panel).getByRole('button', { name: 'Add to calendar (.ics)' }))

      expect(blob?.type).toBe('text/calendar')
      const ics = (await blob!.text()).replace(/\r\n /g, '')
      expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=WE')
      expect(ics).toMatch(/DTSTART:\d{8}T081500/)
      expect(within(panel).getByText(/every Wednesday at 08:15/)).toBeTruthy()

      fireEvent.change(within(panel).getByLabelText('Time'), { target: { value: '' } })
      expect((within(panel).getByRole('button', { name: 'Add to calendar (.ics)' }) as HTMLButtonElement).disabled).toBe(true)
      click.mockRestore()
    })
  })

  describe('events (Phase 10)', () => {
    const section = () => screen.getByRole('region', { name: 'Events' })

    it('adds an event from a preset, edits and deletes it', async () => {
      await addSnapshot(t2Snapshot)
      render(<App />)
      fireEvent.click(within(await screen.findByRole('region', { name: 'Events' })).getByRole('button', { name: 'Add event' }))
      const form = within(section()).getByRole('form', { name: 'Add event' })
      fireEvent.change(within(form).getByLabelText('Preset'), { target: { value: 'GO Fest' } })
      expect((within(form).getByLabelText('Name') as HTMLInputElement).value).toBe('GO Fest')
      fireEvent.change(within(form).getByLabelText('Start'), { target: { value: '2025-07-12' } })
      expect((within(form).getByLabelText(/^End/) as HTMLInputElement).value).toBe('2025-07-13') // 2-day preset
      fireEvent.click(within(form).getByRole('button', { name: 'Add event' }))

      const list = await within(section()).findByRole('list', { name: 'Event list' })
      expect(list.textContent).toContain('GO Fest')
      const [saved] = await listEvents()
      expect(saved).toMatchObject({ name: 'GO Fest', startDate: '2025-07-12', endDate: '2025-07-13' })

      fireEvent.click(within(list).getByRole('button', { name: /^Edit event GO Fest/ }))
      const edit = within(section()).getByRole('form', { name: 'Save event' })
      fireEvent.change(within(edit).getByLabelText('Name'), { target: { value: 'GO Fest Global' } })
      fireEvent.click(within(edit).getByRole('button', { name: 'Save event' }))
      expect(await within(section()).findByText('GO Fest Global')).toBeTruthy()
      expect(await listEvents()).toEqual([{ ...saved, name: 'GO Fest Global' }])

      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
      fireEvent.click(within(section()).getByRole('button', { name: /^Delete event GO Fest Global/ }))
      await waitFor(async () => expect(await listEvents()).toEqual([]))
      expect(within(section()).queryByRole('list', { name: 'Event list' })).toBeNull()
      confirm.mockRestore()
    })

    it('rejects an end date before the start', async () => {
      await addSnapshot(t2Snapshot)
      render(<App />)
      fireEvent.click(within(await screen.findByRole('region', { name: 'Events' })).getByRole('button', { name: 'Add event' }))
      const form = within(section()).getByRole('form', { name: 'Add event' })
      fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Oops' } })
      fireEvent.change(within(form).getByLabelText('Start'), { target: { value: '2025-07-12' } })
      fireEvent.change(within(form).getByLabelText(/^End/), { target: { value: '2025-07-11' } })
      fireEvent.click(within(form).getByRole('button', { name: 'Add event' }))
      expect(await within(form).findByText('Before the start date')).toBeTruthy()
      expect(await listEvents()).toEqual([])
    })

    it('compares an event gap with other days and names events in the data table', async () => {
      const day = (capturedOn: string, caught: number) => ({ ...t2Snapshot, capturedOn, pokemonCaught: caught, totalXp: t2Snapshot.totalXp + caught })
      await addSnapshot(day('2025-07-06', 66_000))
      await addSnapshot(day('2025-07-13', 66_140)) // 20/day
      await addSnapshot(day('2025-07-20', 66_280)) // 20/day
      await addSnapshot(day('2025-07-21', 66_580)) // event day: 300
      await addEvent({ name: 'Community Day', startDate: '2025-07-20', endDate: '2025-07-20' })
      render(<App />)
      const cmp = await screen.findByRole('group', { name: 'Events compared with other days' })
      expect(cmp.textContent).toContain('1 gap during events (1 day) · 2 gaps on other days (14 days)')
      const caughtRow = within(cmp).getAllByRole('row').find((r) => r.textContent?.startsWith('Pokémon caught'))!
      expect(within(caughtRow).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Pokémon caught', '300/day', '20/day', '15×'])
      expect(within(cmp).queryByText(/^To measure an event/)).toBeNull()

      const card = screen.getByRole('region', { name: 'Pokémon caught' })
      const eventCell = within(card).getAllByRole('row').find((r) => r.textContent?.startsWith('2025-07-21'))!
      expect(eventCell.textContent).toContain('Community Day')
    })

    it('exports, imports and deletes events with the rest of the data', async () => {
      await addSnapshot(t2Snapshot)
      const cd = await addEvent({ name: 'Community Day', startDate: '2025-07-20', endDate: '2025-07-20' })
      render(<App />)
      const panel = screen.getByRole('region', { name: 'Settings and data' })
      await screen.findByRole('list', { name: 'Event list' })

      let blob: Blob | undefined
      Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), 'blob:fake'), revokeObjectURL: vi.fn() })
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
      fireEvent.click(within(panel).getByRole('button', { name: 'Export backup' }))
      expect(JSON.parse(await blob!.text()).events).toEqual([cd])
      expect(within(panel).getByText('Exported 1 snapshot and 1 event.')).toBeTruthy()
      click.mockRestore()

      const fest = { ...cd, id: 'e-new', name: 'GO Fest', startDate: '2025-07-12', endDate: '2025-07-13' }
      const text = JSON.stringify({ app: 'pogo-diary', version: 3, snapshots: [], goals: [], events: [cd, fest] })
      fireEvent.change(within(panel).getByLabelText('Backup file'), { target: { files: [new File([text], 'b.json')] } })
      expect(await within(panel).findByText('Imported 0 snapshots and 1 event, skipped 1 already in your diary.')).toBeTruthy()
      expect(await listEvents()).toHaveLength(2)

      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
      fireEvent.click(within(panel).getByRole('button', { name: 'Delete all data' }))
      expect(confirm).toHaveBeenCalledWith('Delete all 1 snapshot and 2 events from this browser? Export a backup first if you might want them back.')
      await waitFor(async () => expect(await listEvents()).toEqual([]))
      confirm.mockRestore()
    })
  })
})
