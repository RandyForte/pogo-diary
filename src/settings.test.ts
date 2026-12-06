import { describe, it, expect } from 'vitest'
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from './settings'

const mem = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('settings storage', () => {
  it('defaults when nothing is saved', () => {
    expect(loadSettings(mem())).toEqual(DEFAULT_SETTINGS)
  })

  it('round-trips', () => {
    const s = mem()
    saveSettings({ dateFormat: 'DMY', distanceUnit: 'mi', autoSave: false }, s)
    expect(loadSettings(s)).toEqual({ dateFormat: 'DMY', distanceUnit: 'mi', autoSave: false })
  })

  it('auto-save is on by default, including for settings saved before it existed', () => {
    const s = mem()
    s.setItem('pogo-diary-settings', '{"dateFormat":"DMY","distanceUnit":"km"}')
    expect(loadSettings(s).autoSave).toBe(true)
  })

  it('ignores malformed or unknown values', () => {
    const s = mem()
    s.setItem('pogo-diary-settings', '{"dateFormat":"YMD","distanceUnit":"furlongs","autoSave":"yes"}')
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS)
    s.setItem('pogo-diary-settings', 'not json')
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS)
  })
})
