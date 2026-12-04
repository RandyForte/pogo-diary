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
