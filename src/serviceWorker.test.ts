import { describe, it, expect, vi } from 'vitest'
import { registerServiceWorker, type SwContainer, type SwRegistration, type SwWorker } from './serviceWorker'

/** Minimal event-target stand-ins for the service worker objects */
const listeners = () => {
  const map = new Map<string, (() => void)[]>()
  return {
    addEventListener: (type: string, l: () => void) => map.set(type, [...(map.get(type) ?? []), l]),
    fire: (type: string) => map.get(type)?.forEach((l) => l()),
  }
}

const fakeWorker = (state = 'installing') => {
  const ev = listeners()
  return { state, postMessage: vi.fn(), addEventListener: ev.addEventListener, fire: ev.fire } satisfies SwWorker & { fire: unknown }
}

const setup = (opts: { controller?: boolean; waiting?: ReturnType<typeof fakeWorker> | null } = {}) => {
  const regEv = listeners()
  const contEv = listeners()
  const reg = {
    waiting: opts.waiting ?? null,
    installing: null as ReturnType<typeof fakeWorker> | null,
    update: vi.fn(() => Promise.resolve()),
    addEventListener: regEv.addEventListener,
  } satisfies SwRegistration
  const container = {
    controller: opts.controller ? {} : null,
    register: vi.fn(async () => reg),
    addEventListener: contEv.addEventListener,
  } satisfies SwContainer
  const onUpdate = vi.fn<(apply: () => void) => void>()
  const reload = vi.fn()
  let check: (() => void) | undefined
  const run = () =>
    registerServiceWorker({ onUpdate, container, scope: '/pogo-diary/', reload, onCheckForUpdate: (c) => (check = c) })
  return { reg, regEv, container, contEv, onUpdate, reload, run, check: () => check?.() }
}

describe('registerServiceWorker', () => {
  it('registers sw.js under the app scope', async () => {
    const t = setup()
    await t.run()
    expect(t.container.register).toHaveBeenCalledWith('/pogo-diary/sw.js', { scope: '/pogo-diary/' })
  })

  it('first install: no update offered, no reload when the worker claims the page', async () => {
    const t = setup({ controller: false })
    await t.run()
    const w = fakeWorker()
    t.reg.installing = w
    t.regEv.fire('updatefound')
    w.state = 'installed'
    w.fire('statechange')
    t.contEv.fire('controllerchange')
    expect(t.onUpdate).not.toHaveBeenCalled()
    expect(t.reload).not.toHaveBeenCalled()
  })

  it('new version installed while the app is open: offers it; apply → skip waiting → reload once', async () => {
    const t = setup({ controller: true })
    await t.run()
    const w = fakeWorker()
    t.reg.installing = w
    t.regEv.fire('updatefound')
    w.fire('statechange') // still installing
    expect(t.onUpdate).not.toHaveBeenCalled()
    w.state = 'installed'
    w.fire('statechange')
    expect(t.onUpdate).toHaveBeenCalledTimes(1)

    expect(t.reload).not.toHaveBeenCalled() // nothing happens until the user clicks
    t.onUpdate.mock.calls[0][0]()
    expect(w.postMessage).toHaveBeenCalledWith('SKIP_WAITING')
    t.contEv.fire('controllerchange')
    t.contEv.fire('controllerchange')
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('a version already waiting from an earlier visit is offered right away', async () => {
    const waiting = fakeWorker('installed')
    const t = setup({ controller: true, waiting })
    await t.run()
    expect(t.onUpdate).toHaveBeenCalledTimes(1)
    t.onUpdate.mock.calls[0][0]()
    expect(waiting.postMessage).toHaveBeenCalledWith('SKIP_WAITING')
  })

  it('checks for a new deploy when asked (e.g. app back in the foreground)', async () => {
    const t = setup({ controller: true })
    await t.run()
    t.check()
    expect(t.reg.update).toHaveBeenCalled()
  })
})
