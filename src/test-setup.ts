// This file is executed before each test file
import 'fake-indexeddb/auto' // IndexedDB for jsdom
import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// Testing Library only auto-unmounts between tests when vitest globals are enabled; do it explicitly
afterEach(() => cleanup())

// jsdom can't draw canvases (and uPlot calls matchMedia on import): stand-in that records what each chart got
vi.mock('uplot', () => {
  class FakeUPlot {
    static instances: { opts: any; data: any }[] = []
    static paths = { stepped: () => () => null }
    constructor(opts: any, data: any, el: HTMLElement) {
      FakeUPlot.instances.push({ opts, data })
      const div = document.createElement('div')
      div.setAttribute('data-testid', 'uplot')
      el.appendChild(div)
    }
    setSize() {}
    destroy() {}
  }
  return { default: FakeUPlot }
})

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver

// Node 25's experimental global localStorage shadows jsdom's and is unusable without --localstorage-file:
// replace it with an in-memory Storage when needed
if (typeof globalThis.localStorage?.clear !== 'function') {
  const data = new Map<string, string>()
  const storage: Storage = {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
}

// jsdom has no 2D canvas and logs "not implemented" for getContext: say there's none (the year card skips drawing)
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext']
