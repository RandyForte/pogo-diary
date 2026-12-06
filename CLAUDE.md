# PoGo Diary

Local-only web app: Pokémon GO profile screenshots → OCR in the browser → personal stats diary (lifetime per-day
rates, change between uploads, charts). No backend; data stays on the device. Unofficial fan tool.

- Live: https://randyforte.github.io/pogo-diary/ (GitHub Pages, deployed on every push to `main`)
- Repo: https://github.com/RandyForte/pogo-diary (public)
- Roadmap: `PLAN.md`. Phases 0–9 are done; Phases 10–10e and 8.5 are done; Phase 11 (year in review): 11.1 done, 11.2–11.3 pushed and waiting for the user's check. Phase 12 (medals) is shelved (in Later / ideas); nothing else is scheduled.

## Working on this project

- **One `PLAN.md` step at a time.** Do it, check it off, add a short dated note under "Notes / log", then stop.
  Several steps in one go only when the user asks (e.g. "do the whole phase").
- Status markers: `[ ]` todo · `[~]` built but not confirmed · `[x]` done. For anything visible (UI, charts, deploy),
  mark `[~]` and ask the user to check it in the browser; only mark `[x]` after they confirm. Pure logic with tests
  can go straight to `[x]`.
- Commit after each confirmed step or phase. Pushing to `main` deploys the live site. The user is the only user and
  prefers visible work pushed early so they can test on their phone; keep it `[~]` until they confirm.
- If a plan step turns out to be a bad idea, change course and log why (e.g. 4.4 uses the on-screen XP bar instead
  of a level XP table).
- Don't add anything that logs into the game or talks to its servers (Terms of Service).

## Commands

```sh
npm run dev          # http://localhost:3000 (copies Tesseract assets first)
npm run test:run     # all tests once (`npm test` = watch mode)
npx tsc              # type-check (tsconfig covers src/ only)
npm run build        # tsc + vite build → dist/, base /pogo-diary/
npm run preview      # serve dist/ at http://localhost:4173/pogo-diary/
npm run dump-ocr     # re-OCR fixtures → fixtures/<name>.ocr.json (needed after changing preprocessing/Tesseract settings)
npm run compare-ocr  # score preprocessing pipelines × page-segmentation modes against fixtures
```

Node 25 locally (runs `scripts/*.ts` directly); CI uses Node 24 and only runs `npm ci`, `tsc`, tests and build.

## Stack

Vite 4 + React 18 + TypeScript · Tesseract.js 7 · uPlot · IndexedDB via idb-keyval · Vitest + Testing Library (jsdom)

## Code map (`src/`)

Pipeline: screenshot → `ocr.ts` → `extract.ts` (+ `photoDate.ts` for the date, `fillFromLevels` for hidden values) → confirm form → `storage.ts` → `stats.ts` → dashboard.

| File | Role |
|---|---|
| `preprocess.ts` | Pure RGBA image ops. `prepareForOcr` = fit to 640px wide → darkest-channel grayscale |
| `ocr.ts` | One reused Tesseract worker, sparse-text mode (PSM 11), self-hosted assets; `recognizeScreenshot()` |
| `ocrUtils.ts` | `flattenWords` (Tesseract blocks → `{text, confidence, bbox}`), browser image/canvas helpers |
| `photoDate.ts` | Capture date + time from image metadata (EXIF/XMP), file name, or file date; hint text for the form |
| `autoSave.ts` | `autoSaveCheck`: save a reading without the form only if it's clean (parsed, no warnings, known name, trusted date) |
| `parse.ts` | `parseNumber` / `parseDistance` / `parseDate`, return null instead of guessing; `fromKm` |
| `extract.ts` | `extractFields(words)`: fuzzy label match → value right of it on the same row; level, XP bar, trainer name |
| `snapshot.ts` | Snapshot types, form ↔ snapshot validation, `groupByTrainer`, `byCapture`, `sanityWarnings`, `suggestTrainerName` |
| `storage.ts` | IndexedDB CRUD: snapshots in `pogo-diary` / `snapshots`, goals in `pogo-diary-goals` / `goals`, events in `pogo-diary-events` / `events` |
| `stats.ts` | `lifetimeRates`, `intervals`, `bestWorst`, `levelEta`, `busyDays`, date helpers (`daysBetween`, `isIsoDate`, `isTime`) |
| `levels.ts` | Level → total XP (Oct 2025 curve, cap 80; source noted in the file); level goals, and `fillFromLevels` (hidden level / XP bar / total XP, captures from 2025-10-15 only) |
| `goals.ts` | Goal types; `goalPace` (reached / missed / needed vs current pace, projected date), `goalProgress` (since the goal was set), goal form validation |
| `yearReview.ts` | `yearSummary`: a year's gains between the readings nearest its edges, level-ups, months (gaps spread evenly), best month; `reviewYears` |
| `yearCard.ts`, `charts/drawYearCard.ts`, `YearReviewSection.tsx` | Year card text (pure) → 1080×1350 canvas → dashboard section with year picker, Share / Download PNG |
| `events.ts` | Game-wide events, form validation, presets; `eventComparison` (gaps mostly in events vs none) |
| `dashboardData.ts` | Pure shaping/formatting for the dashboard and chart series |
| `backup.ts` | Export JSON (`{app, version: 3, exportedAt, snapshots, goals, events}`; v1–2 still read), validate + merge on import |
| `serviceWorker.ts` | Registers `sw.js` (production only); new-version-waiting → banner → skip waiting → reload |
| `reminder.ts` | Weekly reminder `.ics` (RRULE, floating local time, RFC 5545 escaping/folding) |
| `download.ts` | Save generated text or a Blob as a file |
| `settings.tsx` | Date format + distance unit in localStorage, React context |
| `App.tsx` | Screenshot queue (multi-pick, paste, drag-drop), review/confirm, layout, footer |
| `Dashboard.tsx`, `charts/` | Tiles, since-last card, next level, goals, one `MetricCard` per metric (uPlot) |
| `EventsSection.tsx`, `charts/eventMarks.ts` | Event list/form + comparison tables; event strips along the top of each chart |
| `GoalsSection.tsx` | Goal cards (status, pace, progress meter) + add / edit / delete form |
| `SnapshotForm.tsx`, `SnapshotList.tsx`, `DataPanel.tsx`, `ScreenshotPreview.tsx`, `OcrDebug.tsx` | UI pieces |

`scripts/`: `compare-preprocessing.ts`, `dump-ocr.ts`, `imageio.ts` (Node, decode fixtures), `copy-tesseract-assets.mjs`,
`icons/` (`icon.svg` + `make-icons.mjs`: renders `public/icons/*.png` with `rsvg-convert`; PNGs are committed).

`sw/`: `sw.js` (service worker source with placeholders) + `vite-plugin-sw.ts` (build-only; writes `dist/sw.js` with the
precache list and a content-hash version). `public/manifest.webmanifest` uses relative URLs.

## Conventions and decisions

- **Pure logic in plain `.ts` modules with tests; components stay thin.** New features follow this split.
- **Dates are ISO `YYYY-MM-DD` strings**, compared as strings; use `daysBetween` / `addDays` / `isIsoDate` from
  `stats.ts` (UTC-based). `Date.parse` alone accepts `2026-02-30`.
- **Distances are stored in km, always.** Only display converts: the dashboard converts once (`inDisplayUnit`),
  the list/form convert on display, and form input is parsed in the chosen unit.
- **Trainer names are matched case-insensitively** (`trainerKey`).
- **`capturedTime` is optional** (HH:MM, absent when unknown). Daily maths uses one reading per day; only `busyDays` looks within a day.
- **Rates are averaged over each gap between uploads**; same-day uploads collapse to the one with the most XP
  (`onePerDay`). "× average" compares with the lifetime average *as of the start* of the gap.
- **Charts follow the dataviz skill**: one series per chart in `#257de0`, no dual axes, a data table under every
  chart, text never in the series colour. Light mode only (no dark theme yet).
- **Tesseract assets are self-hosted**: `copy-tesseract-assets.mjs` copies the worker, the three LSTM cores and
  `eng` 4.0.0_best_int into `public/tesseract/` (gitignored) before dev/build. URLs must be absolute (the worker
  runs from a blob URL).
- **Offline**: app shell precached; Tesseract files cached on first use (cache named after the tesseract.js
  version). Tesseract's worker uses `workerBlobURL: false` so the service worker sees its downloads. No service
  worker in dev; test it with `npm run build && npm run preview`. A new deploy waits for the user's "Reload".
- **Vite `base`** is `/pogo-diary/` when `mode === 'production'` (build and preview); `isPreview` isn't set in Vite 4.5.

## Testing

- `fixtures/<name>.(png|jpg)` + `.expected.json` (true values) + `.ocr.json` (saved OCR words).
  `fixtures.test.ts` runs `extractFields` + `fillFromLevels` on every `.ocr.json` and fails if an image is missing either JSON.
  After adding a fixture: write its `expected.json`, run `npm run dump-ocr`, run the tests.
- `test-setup.ts` provides `fake-indexeddb`, Testing Library cleanup (needed because vitest globals are off),
  a recording uPlot stand-in (jsdom has no canvas or matchMedia), a `ResizeObserver` stub, a null `canvas.getContext`, and an in-memory
  `localStorage` (Node 25's experimental global one shadows jsdom's).
- App tests turn auto-save off in `beforeEach` (settings in localStorage) so they see the confirm form; the 10d tests turn it on.
- App tests mock `tesseract.js` to return t2's saved OCR words, and stub `loadImageData` / `toCanvas`.
- Testing Library's accessible names can differ from `textContent` around inline elements in jsdom; match headings
  with a whitespace-tolerant regex.

## Gotchas

- macOS filenames are case-insensitive: `dashboard.ts` next to `Dashboard.tsx` breaks the build (hence `dashboardData.ts`, and `GoalsSection.tsx` beside `goals.ts`).
- Node scripts import `src/` modules with explicit `.ts` extensions, and only modules whose own imports are
  type-only or extension-qualified. Vite/Vitest don't need extensions.
- Known leftovers: Dependabot flags Vite 4 / esbuild (dev server only, not the deployed site; the fix is a major
  Vite upgrade). `actions/deploy-pages@v4` targets deprecated Node 20.
- `fixtures/t2–t5` are public Reddit screenshots (t2/t5 show trainer names); the user chose to publish them.
- `fixtures/IMG_*` are the user's own screenshots, gitignored and kept local (their choice). The fixture tests run them
  locally; CI only has t1–t5.
