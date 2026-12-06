// User settings, kept in localStorage, shared through React context.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { type DistanceUnit, type DateOrder, fromKm } from './parse'

export interface Settings {
  /** How to read ambiguous screenshot dates like 7/6/2016; 'auto' guesses from the separator */
  dateFormat: 'auto' | Exclude<DateOrder, 'YMD'>
  /** Display unit; data is always stored in km */
  distanceUnit: DistanceUnit
  /** Save screenshots that read cleanly without showing the confirm form */
  autoSave: boolean
}

export const DEFAULT_SETTINGS: Settings = { dateFormat: 'auto', distanceUnit: 'km', autoSave: true }
const KEY = 'pogo-diary-settings'

/** Read settings, ignoring anything unknown or malformed */
export const loadSettings = (storage: Pick<Storage, 'getItem'> = localStorage): Settings => {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '{}') as Partial<Settings>
    return {
      dateFormat: ['auto', 'MDY', 'DMY'].includes(raw.dateFormat as string) ? raw.dateFormat! : DEFAULT_SETTINGS.dateFormat,
      distanceUnit: raw.distanceUnit === 'mi' ? 'mi' : DEFAULT_SETTINGS.distanceUnit,
      autoSave: typeof raw.autoSave === 'boolean' ? raw.autoSave : DEFAULT_SETTINGS.autoSave,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export const saveSettings = (s: Settings, storage: Pick<Storage, 'setItem'> = localStorage) =>
  storage.setItem(KEY, JSON.stringify(s))

export { fromKm }

const SettingsContext = createContext<{ settings: Settings; update: (patch: Partial<Settings>) => void }>({
  settings: DEFAULT_SETTINGS,
  update: () => {},
})

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings())
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((cur) => {
      const next = { ...cur, ...patch }
      saveSettings(next)
      return next
    })
  }, [])
  return <SettingsContext.Provider value={{ settings, update }}>{children}</SettingsContext.Provider>
}

export const useSettings = () => useContext(SettingsContext)
