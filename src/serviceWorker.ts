// Registers the service worker (production builds only) and reports when a new version is waiting.
// The new worker doesn't take over by itself: the page shows "new version available" and, when the user clicks
// Reload, asks it to skip waiting, then reloads once it controls the page. No reload on the very first install.

/** The parts of ServiceWorkerContainer used here (a stand-in is passed in tests) */
export interface SwContainer {
  controller: unknown
  register(url: string, options: { scope: string }): Promise<SwRegistration>
  addEventListener(type: 'controllerchange', listener: () => void): void
}
export interface SwRegistration {
  waiting: SwWorker | null
  installing: SwWorker | null
  update(): Promise<unknown>
  addEventListener(type: 'updatefound', listener: () => void): void
}
export interface SwWorker {
  state: string
  postMessage(message: unknown): void
  addEventListener(type: 'statechange', listener: () => void): void
}

export interface RegisterOptions {
  /** Called when a new version is installed and waiting; `apply` switches to it and reloads */
  onUpdate: (apply: () => void) => void
  container: SwContainer
  scope: string
  reload: () => void
  /** Hook to re-check for a deploy, e.g. whenever the app comes back to the foreground */
  onCheckForUpdate?: (check: () => void) => void
}

export const registerServiceWorker = async ({ onUpdate, container, scope, reload, onCheckForUpdate }: RegisterOptions) => {
  const reg = await container.register(`${scope}sw.js`, { scope })
  let reloadRequested = false
  container.addEventListener('controllerchange', () => {
    // Only after the user asked: the first install also fires controllerchange (clients.claim)
    if (reloadRequested) {
      reloadRequested = false
      reload()
    }
  })

  const offer = (worker: SwWorker) =>
    onUpdate(() => {
      reloadRequested = true
      worker.postMessage('SKIP_WAITING')
    })

  // A new version may already be waiting from an earlier visit. With no controller, this is the first install.
  if (reg.waiting && container.controller) offer(reg.waiting)
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing
    if (!worker) return
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && container.controller) offer(worker)
    })
  })
  onCheckForUpdate?.(() => void reg.update().catch(() => {}))
  return reg
}

/** Wire up for the real browser: production builds that support service workers */
export const startServiceWorker = (onUpdate: RegisterOptions['onUpdate']) => {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  registerServiceWorker({
    onUpdate,
    container: navigator.serviceWorker as unknown as SwContainer,
    scope: import.meta.env.BASE_URL,
    reload: () => window.location.reload(),
    onCheckForUpdate: (check) =>
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      }),
  }).catch((err) => console.error('Service worker registration failed:', err))
}
