// PoGo Diary service worker. Built into dist/sw.js by sw/vite-plugin-sw.ts, which fills in the three constants.
// - App shell (index.html, hashed JS/CSS, manifest, icons): precached at install, served from the cache, so the
//   app opens offline. A new deploy = a new VERSION = a new worker, which waits until the page asks it to take over
//   ("new version available, reload").
// - Tesseract files (worker, WASM core, language data, ~4 MB each): cached the first time they're fetched and then
//   served from the cache, so reading screenshots works offline after the first one. Only the core this browser
//   uses gets downloaded. The cache is named after the tesseract.js version, so an upgrade fetches fresh files.
/* eslint-env serviceworker */

const VERSION = /*__VERSION__*/ 'dev'
const PRECACHE = /*__PRECACHE__*/ []
const TESSERACT_VERSION = /*__TESSERACT_VERSION__*/ 'dev'

const SHELL_CACHE = `pogo-diary-shell-${VERSION}`
const TESSERACT_CACHE = `pogo-diary-tesseract-${TESSERACT_VERSION}`
const scope = new URL(self.registration.scope)
const inScope = (path) => new URL(path, scope).href

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the HTTP cache so a stale copy can't be precached under a new version
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE.map((p) => new Request(inScope(p), { cache: 'reload' })))),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('pogo-diary-') && k !== SHELL_CACHE && k !== TESSERACT_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

// The page sends this when the user clicks "Reload" on the new-version banner
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

const cacheFirst = async (cacheName, request) => {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}

const fromShell = async (url, request) => (await caches.match(url, { cacheName: SHELL_CACHE })) ?? fetch(request)

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  const path = url.pathname.slice(scope.pathname.length)

  if (path.startsWith('tesseract/')) return event.respondWith(cacheFirst(TESSERACT_CACHE, request))
  // Opening the app (with or without index.html, any query string) → the precached page
  if (request.mode === 'navigate' && (path === '' || path === 'index.html')) return event.respondWith(fromShell(scope.href, request))
  if (PRECACHE.includes(path)) event.respondWith(fromShell(url.origin + url.pathname, request))
})
