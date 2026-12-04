import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import App from './App'

describe('App', () => {
  it('shows the page title', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'PoGo Diary' })).toBeTruthy()
  })

  it('shows the selected screenshot after picking a file', async () => {
    const { container } = render(<App />)
    expect(screen.queryByAltText('Selected Pokémon GO screenshot')).toBeNull()

    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })

    const img = (await screen.findByAltText('Selected Pokémon GO screenshot')) as HTMLImageElement
    expect(img.src).toMatch(/^data:image\/png;base64,/)
    expect(screen.getByRole('button', { name: 'Run OCR' })).toBeTruthy()
  })
})
