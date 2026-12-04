import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import t2 from '../fixtures/t2.ocr.json'
import App from './App'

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

describe('App', () => {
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

  it('runs OCR and shows the parsed stats, with raw output tucked into a debug section', async () => {
    const { container } = render(<App />)
    pickFile(container)
    fireEvent.click(await screen.findByRole('button', { name: 'Run OCR' }))

    const table = await screen.findByRole('table', { name: 'Parsed stats' })
    const value = (label: string) => within(table).getByRole('rowheader', { name: label }).nextElementSibling?.textContent
    expect(value('Trainer')).toBe('Lilyp101')
    expect(value('Level')).toBe('47')
    expect(value('Level XP')).toBe(`${(39774767).toLocaleString()} / ${(21000000).toLocaleString()}`)
    expect(value('Distance Walked')).toBe(`${(12592.1).toLocaleString()} km`)
    expect(value('Pokémon Caught')).toBe((66369).toLocaleString())
    expect(value('PokéStops Visited')).toBe((11779).toLocaleString())
    expect(value('Total XP')).toBe((139774767).toLocaleString())
    expect(value('Start Date')).toBe('2016-07-14')

    const debug = container.querySelector('details')!
    expect(debug.open).toBe(false)
    expect(within(debug).getByText('Debug: raw OCR output')).toBeTruthy()
  })
})
