# PoGo Diary — Roadmap

Local-only web app: upload Pokémon GO profile screenshots → OCR in the browser → personal
stats diary (lifetime per-day averages, change between uploads, charts). No backend; data stays on the device.

**Stack:** Vite + React + TypeScript · Tesseract.js (OCR) · uPlot (charts) · IndexedDB (idb-keyval) · Vitest · GitHub Pages

**How to use this file:** do one step at a time. Each step should end with something you can
run or see. Check it off, add a short note if useful, then move on.

Legend: `[ ]` todo · `[~]` in progress · `[x]` done

---

## Phase 0 — Setup
- [x] 0.1 `git init`, `.gitignore`, short README with the idea + "unofficial fan tool" disclaimer
- [x] 0.2 Scaffold Vite + TypeScript app; `npm run dev` shows a "PoGo Diary" page
- [x] 0.3 Add Vitest with one trivial passing test (`npm test`)
- [x] 0.4 Add sample profile screenshots to `fixtures/` (user supplies) + a `<name>.expected.json` per image with the true values

## Phase 1 — Raw OCR (prove it can read the screen)
- [x] 1.1 File picker on the page; show the selected screenshot
- [x] 1.2 Run Tesseract.js on it; dump raw recognized text to the page
- [x] 1.3 Also dump words with bounding boxes (debug view, boxes drawn over the image)
- [x] 1.4 Try grayscale/threshold/scale preprocessing on a canvas; keep whichever reads the fixtures best

## Phase 2 — Field extraction (pure, tested)
- [x] 2.1 `parseNumber()` / `parseDistance()` / `parseDate()` helpers + unit tests ("1,234,567", "12,345.6 km", date formats)
- [x] 2.2 `extractFields(words)`: fuzzy-find each label, take the nearest value → typed object
- [x] 2.3 Fixture test: OCR output of each fixture → matches `expected.json` (save OCR output as JSON so tests don't run Tesseract)
- [x] 2.4 Extract trainer name + level
- [x] 2.5 Wire it in: page shows parsed fields instead of raw text

## Phase 3 — Confirm & save
- [x] 3.1 Confirm form: parsed values in editable inputs next to the screenshot, plus a "captured on" date (defaults to today)
- [x] 3.2 Save confirmed snapshot to IndexedDB; list saved snapshots below
- [x] 3.3 Edit / delete a saved snapshot
- [x] 3.4 Group snapshots by trainer name (supports alt accounts)
- [x] 3.5 Sanity warnings: total went down, start date changed, implausible rate (warn, don't block)

## Phase 4 — Stats (pure, tested)
- [x] 4.1 Lifetime per-day rates (total ÷ days since start date) + tests
- [x] 4.2 Interval deltas between consecutive snapshots (delta, per-day, × lifetime avg) + tests
- [x] 4.3 Best / worst interval per metric + tests
- [x] 4.4 XP pace → estimated days to next level (level XP table) + tests

## Phase 5 — Dashboard
- [x] 5.1 Stat tiles: totals + lifetime per-day for each metric
- [x] 5.2 "Since last upload" card ("+4,012 catches in 7 days — 3.1× your average")
- [x] 5.3 Cumulative line chart per metric (uPlot)
- [x] 5.4 Per-interval rate step chart, highlighting best/worst periods
- [x] 5.5 Trainer switcher (if more than one trainer)
- [x] 5.6 Note in the UI: rates are averaged over each gap between uploads

## Phase 6 — Data safety & settings
- [x] 6.1 Export all data to JSON file
- [x] 6.2 Import JSON (merge, skip duplicates)
- [x] 6.3 Settings: date format (M/D vs D/M), units (km/mi), clear all data

## Phase 7 — Ship
- [x] 7.1 Upload several screenshots at once + paste-from-clipboard + drag-and-drop
- [x] 7.2 Mobile layout pass (most uploads will come from phones)
- [x] 7.3 GitHub Pages deploy via GitHub Action; verify OCR worker/traineddata load under the base path
- [x] 7.4 Footer disclaimer: unofficial, not affiliated with Niantic / Scopely / Nintendo / The Pokémon Company

## Phase 8 — Goals
- [x] 8.1 `goalPace()` (pure) + tests: target value + target date → per-day pace needed vs current pace (recent interval and lifetime), projected date, on track / days ahead or behind; goal already reached; target date passed
- [x] 8.2 Goal storage (IndexedDB) + add / edit / delete per trainer and metric (e.g. "100,000 caught by 2026-12-31")
- [x] 8.3 Goal cards on the dashboard: "Need 41/day · doing 28/day · at this pace: Feb 3", with a progress meter
- [x] 8.4 Goals in export/import: backup version 2, still reads version 1 files
- [x] 8.5 Level goals (added 2026-12-05, user request): "Level 70 by …" from the current XP-per-level table

## Phase 9 — Install as an app + upload reminders
- [x] 9.1 Web app manifest + icons: installable on Android, iOS (Add to Home Screen) and desktop
- [x] 9.2 Service worker: cache the app and the Tesseract files so it opens and reads screenshots offline; "new version available, reload" prompt after a deploy
- [x] 9.3 In-app nudge: "Last upload 9 days ago, add a screenshot for finer charts"
- [x] 9.4 Weekly reminder as a downloadable calendar event (.ics, repeats weekly, day/time picked by the user). Browsers can't reliably schedule notifications without a server, so a calendar reminder is the dependable local option

## Phase 10 — Event tags
- [x] 10.1 Events (name, start date, end date) + add / edit / delete; a few presets to fill in (Community Day, GO Fest, Spotlight Hour)
- [x] 10.2 Event ranges shaded and labelled on the charts
- [x] 10.3 `eventComparison()` (pure) + tests: per-day rate during events vs other weeks. Rates are averaged per gap between uploads, so only count gaps mostly inside an event, and suggest uploading at an event's start and end
- [x] 10.4 Events in export/import

## Phase 10b — Captured-on date from the screenshot (added 2026-12-05, user request)
- [x] 10b.1 `photoDate()` (pure) + tests: date the screenshot was taken from its metadata (JPEG EXIF, PNG eXIf / XMP), else from the file name (Android, Mac, Windows, camera-style names), else the file's modified date if it's before today; reject dates before Pokémon GO's release or in the future. Pre-fill "captured on" with it and say where it came from, so old screenshots land on the right day

## Phase 10c — Busy days and trainer name (added 2026-12-05, user request)
- [x] 10c.1 Trainer name defaults to a saved trainer: OCR found none → the most recently updated trainer; OCR's name matches a saved one ignoring case, or is one OCR slip away → the saved spelling. Saved names offered as suggestions in the name field
- [x] 10c.2 Capture time (optional HH:MM) read like the date (metadata, file name, file date) and editable beside "captured on"; stored on the snapshot; the same-day duplicate warning only fires for the same time (or no time)
- [x] 10c.3 Busy days: for each day with 2+ uploads, first vs last upload of the day: gains and per-hour rates. Charts and per-day rates stay one point per day (the latest reading)

## Phase 10d — Save clean readings automatically (added 2026-12-05, user request)
- [x] 10e.1 Fill in a hidden level / XP bar / total XP from the level table (added 2026-12-05, user request)
- [x] 10d.1 `autoSaveCheck()` (pure) + tests: a screenshot saves without the confirm form when every required value parsed, there are no sanity warnings, the date isn't from the file's date, and the name matches a saved trainer (or it's the first trainer). Otherwise the form shows with the reasons. "Saved automatically" banner with Undo / Edit per snapshot; setting to turn it off (on by default)

## Phase 11 — Year in review card
- [x] 11.1 `yearSummary()` (pure) + tests: totals gained in a year from the snapshots nearest Jan 1 and Dec 31 (show the actual date range used), best month, level-ups, per-day averages
- [~] 11.2 Draw the card on a canvas (fixed size, works in the share sheet) → download PNG / Web Share API on phones
- [~] 11.3 Year + trainer picker; only offer years with enough snapshots

## Later / ideas (unscheduled)
- Medal progress (was Phase 12, shelved 2026-12-06): OCR the medal detail screen (name + current value), tier thresholds table, confirm-and-save, next-tier ETA. Needs medal detail screenshots, which the user finds too much effort; the medal grid has no names or numbers (see log)
- Other game languages
- Parse other screens (journal)

---

## Notes / log
<!-- Short dated notes as steps are completed, e.g. "2026-12-03 — 1.2: Tesseract misreads 'XP' as 'KP' on dark bg" -->
- 2026-12-04 — Review: reopened 0.2 (no `index.html`/`tsconfig.json`, page never loaded), 0.4 (one fixture, no `expected.json`), 1.1–1.2 (code written but untested; `tesseract.js` not installed), 1.3–1.4 (not implemented; `preprocessImage` is a stub, `mockOCR` is unused placeholder).
- 2026-12-04 — 0.2: added `index.html` + `tsconfig.json`; installed `tesseract.js`; pinned `@testing-library/jest-dom` to ^7.0.1 (v8 needs vitest 5). `npm run build` and dev server work.
- 2026-12-04 — 1.1: component test covers picking a file → preview + "Run OCR" button.
- 2026-12-04 — 1.2: ran the app's Tesseract call (eng, no preprocessing) on `t1.png` in Node: every Total Activity value, level, and XP bar read correctly. Labels are slightly noisy ("Pokéstops", icon junk like "(xp", "(© start"), which 2.2's fuzzy matching will need to handle. Trainer name is hidden by the iOS "Game Mode" banner in this fixture. Confirmed working in the browser (dev server) too.
- 2026-12-04 — 1.3: `flattenWords()` (tested) turns Tesseract blocks into `{text, confidence, bbox}`; v7 needs `recognize(img, {}, { blocks: true })`. SVG overlay (viewBox = natural image size) draws boxes coloured by confidence, plus a word table. On `t1.png`: 86 words, all stat values ≥ 95% confidence, boxes match the image. Removed unused `mockOCR`. Confirmed in the browser.
- 2026-12-04 — 0.4: added t2–t5 (public Reddit screenshots: 4 resolutions, Valor/Instinct backgrounds, European number/date format in t3, level-50 no-XP-bar in t3/t4, names visible in t2/t5) + `expected.json` for all 5, transcribed by eye. Baseline OCR (no preprocessing): 32/35 values found. All 3 misses are the big coloured level number (red on pink, yellow on cream), a target for 1.4.
- 2026-12-04 — 1.4: `src/preprocess.ts` (pure RGBA functions, tested): grayscale, darkest-channel grayscale, Otsu + adaptive threshold, scale/fitWidth. `npm run compare-ocr` scores every pipeline × page-segmentation mode against the fixtures. Sparse-text mode is the big win (it finds the coloured level number). Chosen: fit to 640px wide → darkest-channel gray → sparse mode = 35/35, ~330ms/img (vs 33/35, ~650ms raw). Otsu added nothing on top. Note: sparse mode can split labels and values onto separate lines, so 2.2 should pair them by bbox position, not by line. Confirmed in the browser.
- 2026-12-04 — 2.1: `src/parse.ts`. `parseNumber` takes any thousands separator (`,` `.` space `'`). `parseDistance`: a final `.`/`,` + 1–2 digits is the decimal mark, `mi` converted to km. `parseDate` returns ISO `YYYY-MM-DD`: 4-digit first part = Y/M/D, a part >12 decides M/D vs D/M, else `/` = M/D/Y and `-`/`.` = D/M/Y; optional explicit order for 6.3's setting. Returns null instead of guessing. 63 parser tests incl. every fixture value as displayed.
- 2026-12-04 — 2.2: `src/extract.ts`. Labels matched by keyword (accents/case/punctuation ignored, ~1 typo per 4 letters). Row with most keyword hits wins, ties → topmost (avoids "You walked 32.3 km this week"). Value = first run of words right of the label on the same row that parses, nearest first and longest run first (skips the "(x)" button on t3). On real OCR of t1–t5: 25/25 values correct. Added `scripts/dump-ocr.ts` + `scripts/imageio.ts` ready for 2.3.
- 2026-12-04 — 2.3: `npm run dump-ocr` saves `fixtures/<name>.ocr.json` (the app's exact OCR pipeline). `src/fixtures.test.ts` runs extractFields on each and compares with expected.json: 5/5 pass, and a deliberately wrong expected value fails. It also fails if an image lacks expected/ocr JSON. Re-run dump-ocr after changing preprocessing or Tesseract settings.
- 2026-12-04 — 2.4: also extract `trainerName`, `level`, `levelXp`. Level = 1–2 digit number (1–80) directly above the "LEVEL" caption, which skips "…at level 66!". levelXp = `a/ b` right of the caption with b ≥ 1000 (skips the "0/4" counter); null from level 50. Name = 3–15 letters/digits on the line directly above "& <buddy>", same left edge. Alignment tolerance uses the smaller box (a 66px junk "&" on t1 pulled in "more"). Scrolled profiles (t3/t4) → null. Fixture test now checks all 8 fields: 5/5.
- 2026-12-04 — 2.5: after OCR the page shows a "Parsed stats" table (`src/ParsedFields.tsx`; missing values shown as "not found"). Raw text, word table and box overlay toggle moved into a collapsed "Debug" section. Component test mocks Tesseract with t2's saved OCR words and checks every displayed value. Added Testing Library cleanup to test-setup (a stale render from an earlier test was getting the click). Confirmed in the browser.
- 2026-12-04 — Phase 3 (built together; confirmed in the browser):
  - 3.1 `SnapshotForm`: OCR values in editable inputs beside the screenshot (now max 360px wide), "captured on" defaults to today (local date). Numbers can be typed with separators. Required fields block saving; level XP optional (both or neither). Empty inputs have an orange border so missed fields stand out. Replaced the read-only ParsedFields table.
  - 3.2 `src/storage.ts` (idb-keyval, store `pogo-diary`/`snapshots`, key = random UUID). Saved snapshots listed below; survives reload. Tests use `fake-indexeddb`.
  - 3.3 Edit (same form, keeps id/createdAt) and Delete (asks first).
  - 3.4 `groupByTrainer`: case-insensitive, one table per trainer, oldest first, shows the latest spelling.
  - 3.5 `sanityWarnings` (shown live in the form, never blocks): a total went down / is higher than a later snapshot, level went down, start date differs, same-day duplicate, captured-on in the future or before start date, implausible per-day rise (>200 km, 10k catches, 5k stops, 20M XP).
- 2026-12-04 — Phase 4 (`src/stats.ts`, 18 tests):
  - 4.1 `lifetimeRates`: total ÷ days since start date (min 1 day). t2 check: 3,293 days, 20.15 catches/day.
  - 4.2 `intervals`: delta, per-day, and × lifetime average *as of the interval's start*. Same-day re-uploads collapse to the reading with most XP (`onePerDay`), so there are no 0-day intervals. vsLifetime is null if that average is 0.
  - 4.3 `bestWorst`: highest/lowest per-day interval for each metric; ties → earlier interval.
  - 4.4 `levelEta`: **changed from the plan**, uses the on-screen "current / needed" XP bar instead of a hard-coded level XP table (the newer levels' requirements aren't reliably known and change with game updates). Rate = latest interval's XP/day, or lifetime average with one snapshot. Also reports `xp-done` (only level-up tasks left, e.g. t2), `no-target` (no bar), `no-pace` (no XP gained).
- 2026-12-04 — Phase 5 (built together; confirmed in the browser). `src/Dashboard.tsx` + `src/dashboardData.ts` (pure, tested) + `src/charts/`. Followed the dataviz skill: one series per chart in categorical slot 1 (#257de0, validated), no legend (title names it), one chart per metric (no dual axes), 2px lines, 8px ringed dots, solid hairline grid, crosshair tooltip via textContent, a data table under every chart. Light mode only (the app has no dark theme yet).
  - 5.1 Stat tiles: compact total (full value on hover and in tables) + lifetime per-day.
  - 5.2 "Since last upload" card: "+700 catches in 7 days · 3.7× your average". Also a next-level line from 4.4's `levelEta`.
  - 5.3 Cumulative line (area wash) per metric.
  - 5.4 Per-day step chart per metric, best period shaded blue wash, slowest grey wash, named in a caption (not colour alone), lifetime average as a labelled solid hairline. Highlights only with 2+ intervals.
  - 5.5 Trainer `<select>` when 2+ trainers; defaults to the most recently updated.
  - 5.6 Note under the charts: rates are averaged over each gap between uploads.
  - Tests: uPlot is replaced by a recording stand-in in test-setup (jsdom has no canvas/matchMedia), so tests check the data each chart gets, not pixels.
- 2026-12-04 — Phase 6 (built together; confirmed in the browser). New "Settings & data" card at the bottom (`src/DataPanel.tsx`).
  - 6.1 Export: `pogo-diary-YYYY-MM-DD.json` = `{ app, version: 1, exportedAt, snapshots }` (`src/backup.ts`).
  - 6.2 Import: file-level checks (JSON, app marker, not from a newer version); each record shape-checked and unreadable ones skipped; merge never overwrites. Duplicates = same id, or same trainer + day + total XP. Reports added / duplicate / unreadable counts.
  - 6.3 Settings in localStorage (`src/settings.tsx`, React context). Screenshot date format (auto / M/D/Y / D/M/Y) feeds `extractFields`. Distance unit km/mi: **storage stays km**; the dashboard converts once up front (`inDisplayUnit`), the list/form convert on display, and the form's typed distance is read in the chosen unit (`parseDistance` default unit). "Delete all data" asks first.
  - Also: shared strict `isIsoDate` (Date.parse accepted 2026-02-30); tests got an in-memory localStorage because Node 25's experimental global one shadows jsdom's.
- 2026-12-04 — Phase 7 (confirmed on the live site, desktop + phone):
  - 7.1 Screenshot queue: picker takes several files, paste (images only; text pastes untouched), drag-and-drop anywhere with an overlay. OCR runs automatically, one at a time, on one reused Tesseract worker (`src/ocr.ts`); confirm form shows "(1 of N)" with Save / Skip and thumbnails of what's next. Removed the "Run OCR" button. Split out `ScreenshotPreview` and `OcrDebug`.
  - 7.2 Mobile: 44px buttons, 16px inputs (no iOS focus zoom), grids use `minmax(min(…, 100%), 1fr)` so nothing is wider than a 320px phone, form has no fixed min-width, tighter padding under 600px.
  - 7.4 Footer: unofficial fan tool, not affiliated with Niantic / Scopely / Nintendo / The Pokémon Company / Game Freak; screenshots read on device, nothing uploaded.
  - Note for 7.3: Tesseract loads its worker, WASM core and `eng` language data from the jsDelivr CDN by default (screenshots never leave the device, but the CDN sees the request).
- 2026-12-04 — 7.3 prep: Tesseract worker + 3 LSTM cores (relaxed-SIMD / SIMD / plain) + `eng` 4.0.0_best_int data copied into `public/tesseract/` by `scripts/copy-tesseract-assets.mjs` (predev/prebuild; gitignored; ~15 MB), `ocr.ts` points at them with absolute URLs under `BASE_URL`. Vite `base` = `/pogo-diary/` in production mode (build + preview); `isPreview` isn't set by Vite 4.5, so mode is the signal. Checked with `vite preview`: index, JS, CSS and all 5 Tesseract files return 200 under /pogo-diary/. Workflow `.github/workflows/deploy.yml`: Node 24, npm ci, tsc, tests, build, Pages deploy. Decided: public repo; fixtures t2–t5 published as-is (user's call).
- 2026-12-04 — 7.3 published: public repo https://github.com/RandyForte/pogo-diary, Pages (Actions build) at https://randyforte.github.io/pogo-diary/. First workflow run green (build 25s incl. tsc + tests, deploy 9s). Live check: index, JS, CSS and all 5 Tesseract files 200 under /pogo-diary/. Confirmed working on the live site (desktop + phone). Note: deploy-pages@v4 targets Node 20 (deprecated; GitHub forces Node 24): bump when a newer major is out.
- 2026-12-05 — 8.1: `src/goals.ts` `goalPace(snapshots, {metric, target, targetDate}, today)` (12 tests). Statuses: `reached` (first snapshot at/above target, days early or late, even if the date has passed), `missed` (target date before today and still short, `shortBy`), `active`. Active = needed/day from the latest capture date to the target date (min 1 day) vs recent-interval and lifetime pace; projection uses recent pace, lifetime with one snapshot (same rule as `levelEta`); `daysAhead` = target date − projected date, `onTrack` when ≥ 0; no projection if not gaining. A target date of today still counts as active.
- 2026-12-05 — 8.2–8.4 (built together; confirmed by the user 2026-12-05):
  - 8.2 Goals live in their own IndexedDB database `pogo-diary-goals` / `goals` (idb-keyval can't add a second store to the existing `pogo-diary` database without a version upgrade). Goal = `{id, createdAt, trainerName, metric, target (km for distance), targetDate, createdOn}`. Editing keeps `createdOn`. Pure form logic in `goals.ts` (`goalFromForm`, `goalFormFromGoal`, `goalsForTrainer`, `goalInDisplayUnit`); distance typed and shown in the chosen unit, stored in km.
  - 8.3 "Goals" section on the dashboard (`src/GoalsSection.tsx`) for the selected trainer, between "since last upload" and the charts: title, status ("On track · 6 days ahead" / "Behind · 27 days late at this pace" / reached / missed), "Need 23/day · doing 30/day · at this pace: Feb 4" and a meter. **The meter shows progress since the goal was set** (from the reading on or before `createdOn`), not current ÷ target: with lifetime totals that would start nearly full. Meter = blue 450 fill on blue 100 track (dataviz: same-ramp track); status is text, not colour. Wording in `goalCardText` (`dashboardData.ts`, tested).
  - 8.4 Backup version 2 adds `goals`; version 1 files still import (no goals). Goals shape-checked (`validGoal`), merged without overwriting (same id, or same trainer + stat + target + date = duplicate). Export/import messages count goals; "Delete all data" clears goals too.
  - Named the component `GoalsSection.tsx`: `Goals.tsx` collided with `goals.ts` on macOS (case-insensitive imports).
- 2026-12-05 — Phase 9 (built together; checked in headless Chrome against `vite preview`, confirmed by the user 2026-12-05):
  - 9.1 `public/manifest.webmanifest` (relative URLs, so it works under /pogo-diary/; standalone; #f5f5f5) + icons in `public/icons/`: an original rising-line-chart icon on the series blue (no Pokémon imagery). Source `scripts/icons/icon.svg`; `node scripts/icons/make-icons.mjs` renders the PNGs with `rsvg-convert` (192/512 rounded, 512 maskable full-bleed, 180 apple-touch, 32 favicon); the PNGs are committed so CI doesn't need it. Chrome: no manifest or installability errors.
  - 9.2 Hand-written service worker (`sw/sw.js`) rather than vite-plugin-pwa (fewer moving parts on Vite 4). `sw/vite-plugin-sw.ts` writes `dist/sw.js` at build time with the precache list (emitted files + public files except Tesseract) and a content hash as the version. App shell precached and served cache-first. **Tesseract files are cached on first use** (cache named after the tesseract.js version), not precached: the three cores are ~4 MB each and a browser only uses one. So offline OCR works after one screenshot has been read online. Tesseract's worker now starts from its real URL (`workerBlobURL: false`) so it's inside the service worker's scope. Update flow (`src/serviceWorker.ts`, tested with stand-ins): a new version waits; banner "A new version of PoGo Diary is available. Reload" → skip waiting → reload once it takes over (no reload on first install); re-checks for a deploy when the app comes back to the foreground. Registered in production builds only. Headless Chrome check: page controlled, offline reload + offline OCR of t2 worked, only the relaxed-SIMD core was cached, a changed sw.js showed the banner and Reload switched caches.
  - 9.3 Nudge under the dashboard header when the shown trainer's latest upload is ≥ 7 days old (`uploadNudge`, `NUDGE_AFTER_DAYS`).
  - 9.4 "Weekly reminder" in Settings & data: day + time → `pogo-diary-reminder.ics` (`src/reminder.ts`, tested): weekly RRULE, floating local time (stays at the chosen local time when travelling), first date = next matching day whose time hasn't passed, 15 minutes, alert at start, link to the app; text escaped and lines folded at 75 octets (RFC 5545). Also an "Install" hint (browser menu / Share → Add to Home Screen). Shared `src/download.ts` for file downloads.
- 2026-12-05 — Phase 10 (built together; checked in headless Chrome, waiting for the user's check):
  - 10.1 Events are game-wide (not per trainer): `{id, createdAt, name, startDate, endDate}`, both ends inclusive, in their own IndexedDB database `pogo-diary-events`. `src/events.ts` (pure, tested): form validation (blank end = one day, end ≥ start, ≤ 120 days to catch a mistyped year), presets Community Day (1 day), GO Fest (2), Spotlight Hour (1): picking one fills the name, and the start date fills the end. "Events" card under the charts (`src/EventsSection.tsx`) with add / edit / delete, newest first.
  - 10.2 **Changed from "shaded"**: events are a thin strip in secondary ink along the top of every chart, with the name under it where it fits (labels never overlap; the rest are in the table). A full-height wash would clash with the rate chart's best (blue) / slowest (grey) washes, and the dataviz skill keeps texture fills opt-in only. The data tables got an "Events" column naming events in each gap. Pure `eventSpans`; plugin `src/charts/eventMarks.ts`. Also fixed: the "lifetime average" label inherited right alignment from uPlot's axis drawing and was cut off ("time average").
  - 10.3 `eventComparison`: a gap counts as "during events" when ≥ half its days are event days, as "other days" when it has none; gaps in between are left out of both and counted. Rates are time-weighted (total gained ÷ total days). A gap covers its first upload's day up to the day before the next upload, so a one-day event is measured by uploading on the event morning and the morning after (the tip says so when an event has no matching gap). Per event: every gap mostly inside it is combined (a 2-day GO Fest with daily uploads = 2 gaps), shown as × other days per stat. Wording in `comparisonView`.
  - 10.4 Backup version 3 adds `events`; versions 1–2 still import. `validEvent`, `mergeEvents` (same id, or same name ignoring case + dates = duplicate). Export / import / delete-all messages count events.
- 2026-12-05 — 10b.1 (user request; built, waiting for the user's check): `src/photoDate.ts` (pure, 25 tests). Order: (1) metadata: PNG `eXIf` / JPEG APP1 EXIF (DateTimeOriginal → DateTimeDigitized → DateTime, both byte orders), else XMP (`exif:DateTimeOriginal`, `photoshop:DateCreated`, `xmp:CreateDate`); (2) file name: Android, Mac, Windows, IMG_/PXL_ and MIUI patterns; (3) the file's modified date, **only if before today** (phone pickers often hand over a fresh copy, so "today" means nothing). Dates before 2016-07-06 (release) or after today are skipped. The confirm form pre-fills "captured on" and the label says where it came from: "from the screenshot" / "from the file name" / "from the file's date, check it" / "today: no date found in the screenshot". Real data: t1.png (iPhone screenshot) carries `DateTimeOriginal 2026:12:03` in eXIf and the same in XMP; the Reddit JPEGs t2–t5 are stripped. Chrome check: t1 → 2026-12-03 from the screenshot; t2 → its download date from the file date (hence "check it").
- 2026-12-05 — Phase 10c (user request; built, checked in headless Chrome, waiting for the user's check):
  - 10c.1 `suggestTrainerName` (snapshot.ts, tested): no OCR name → the most recently updated saved trainer; same name ignoring case → saved spelling; within 1 edit (names < 8 letters) or 2 (8+) of exactly one saved name → that name; otherwise OCR's reading (a new trainer). The label says why ("matched to your saved trainer; read as “…”" / "not read from the screenshot; your saved trainer"). Saved names offered via a `<datalist>`. Note: a genuinely new second account one letter away from a saved one gets snapped to it; the hint makes that visible and the field is editable.
  - 10c.2 Optional `capturedTime` (HH:MM, local) on snapshots: absent rather than null when unknown, so older snapshots and backups are unchanged (no backup version bump; `validSnapshot` keeps it when valid). `photoDate` now returns a time too: EXIF/XMP time, file-name time (Android `-101530`, Mac ` at 10.15.30` incl. AM/PM, Windows ` 101530`, MIUI `-10-15-30`, no-separator `20250720101530`), or the file's modified time. Time field beside "captured on" (no orange "missing" border). Same-day duplicate warning only when either has no time or the times match ("… Add the time to keep both."). Saved list shows the time and sorts by date then time (`byCapture`).
  - 10c.3 `busyDays` (stats.ts): days with 2+ uploads, newest first; within a day readings ordered by total XP (only goes up, so it works without times), ties by time; per-hour rates when both ends have a time. "Busy days: first vs last upload of the day" card after "Since last upload": the 3 most recent, the rest under a disclosure. Charts and per-day rates still use one reading per day (`onePerDay`, most XP).
- 2026-12-05 — Phases 10, 10b, 10c pushed to the live site before confirmation, at the user's request (easier to test on the phone with real photos; single-user tool). Still `[~]` until confirmed.
- 2026-12-05 — User confirmed on the phone: the new-version banner + reload works (9.2), and Phases 10, 10b, 10c work.
- 2026-12-05 — 10d.1 (user request; pushed for a phone check): `src/autoSave.ts` `autoSaveCheck` (pure, tested) runs the same checks the form would show, with distances kept in km (no display rounding). Saves without the form when: every required value parses; no sanity warnings; the date isn't from the file's own date; the name matches a saved trainer (any name is fine for the first trainer). A name that wasn't read only passes with a single saved trainer to default to. Otherwise the confirm form shows "Not saved automatically:" with the reasons. Auto-saved snapshots are listed in a "Saved automatically" banner with Edit (scrolls to the edit form) and Undo, cleared when the next batch is added. Setting "Save screenshots automatically when everything reads cleanly" (on by default, also for settings saved before it existed). Chrome check: clean t2 copy saved by itself; t1 (another player's account, name hidden by the iOS Game Mode banner) stopped with "went down" / "start date differs" warnings.
- 2026-12-05 — 8.5 (user request; pushed for a phone check): `src/levels.ts` = the XP curve introduced with the cap raise to 80 on 2025-10-15, from https://pokemongoxp.com/raw-data/ (links the official post https://pokemongo.com/post/pgo-leveling-update-details-2025). The Fandom wiki refused automated fetches (HTTP 402), so it's a single source, but the milestones agree with other guides and fixture t1 matches exactly (level 65 starts at 54,603,000; 54,999,269 − that = the 396,269 on its bar; 5,250,000 to level 66). Note 4.4 avoided a level table because the curve changes; that's why this one is dated and only used for goals. "Level" is a choice in the goal form's Stat list: stored as a total-XP goal with `level` kept (form shows "= 85,853,000 total XP", plus "plus its Level-Up Research" from 71). **Reached = a screenshot shows the level**, not XP alone: from 71 the research is needed too, and pre-October-2025 screenshots were levelled on the old cap-50 curve (t2: level 47 with 139.8M XP). XP there but level not shown → "XP reached" + what's left. Backups keep `level` on XP goals (no version bump; older versions just drop it).
- 2026-12-05 — 10e.1 (user request; pushed for a phone check): user added 21 of their own screenshots (Aug–Dec 2026). OCR read every visible value right; the misses were a level scrolled off screen (7 shots) and one "Total XP" label misread ("Touaixe", IMG_1603). `fillFromLevels` (levels.ts) fills level / bar / total XP from the others, only for captures from 2025-10-15 (the current curve) and only when exact: level from the bar's "needed" (unique per level, checked against total XP), else from total XP up to level 70 (71+ also need research), total XP = level start + bar, bar = total XP − level start. Disagreeing values → nothing filled; read values never change. `extractFields` now reads the bar from the LEVEL caption even when the number is cut off (IMG_1580). The form marks filled values ("worked out from the XP"); auto-save treats them as read. Reverses 4.4's "no level table" for these screenshots only, because the table now matches every one of the user's screenshots. Fixture test now runs extract + fill against true values (expected.json has `capturedOn`), and the glob picks up `.PNG`. A screenshot with no date at all counts as today, so a pre-Oct-2025 screenshot with no date and the level hidden would be filled from the new curve; the user's phone screenshots all carry their date.
- 2026-12-06 — 11.1: `src/yearReview.ts` `yearSummary(snapshots, year)` (pure, 11 tests). The year is measured between the readings nearest Jan 1 of the year and Jan 1 of the next year (a reading on day D covers from D, same rule as the event comparison), each up to 31 days outside the year; a tie (one day before vs one day after) goes to the reading inside the year. Returns both readings, `startOffsetDays` / `endOffsetDays` (0 = exact; how much of the year is missing or extra) so the card can show the real range; a year in progress ends at the latest reading. Totals gained, per day, × lifetime average at the start, levels from → to and the first reading at each new level. **Months are estimated**: each gap's gains are spread evenly over its days (only days inside the year count); best month per stat = highest per-day rate among months at least half covered, with `longestGapDays` so the card can flag a month that came from one long gap. null without two different days to measure between; what counts as "enough" is left to 11.3.
- 2026-12-06 — User confirmed 10d (auto-save), 8.5 (level goals) and 10e (fill hidden level / XP) work.
- 2026-12-06 — 11.2 + 11.3 (user asked to keep going on Phase 11; checked in headless Chrome with the user's own Aug–Dec readings, pushed for a phone check):
  - 11.2 Card text in `src/yearCard.ts` (`yearCardView`, pure, tested); drawing in `src/charts/drawYearCard.ts`, fixed 1080 × 1350 (4:5). Contents: trainer, "2026 in review" (or "2026 so far" while the year is going), the real date range + days + screenshot count, gains per stat with per day, × lifetime average and best month, levels from → to (up to 4 level-ups listed with dates, more summarised), and a 12-column chart of XP per day by month. Dataviz rules: one series in the series blue, text in text inks, one direct label (the best month), month table under the card ("Months as a table"). **Months with less than half their days covered are drawn in a paler step of the blue** and the note says so: with readings starting Aug 26 and the latest on Dec 5, the 4-day December estimate was the tallest bar and read as the best month. Footer: the unofficial / not-affiliated line. Share button (Web Share API with a PNG file, where the browser can share files) and Download PNG (`downloadBlob`, `download.ts`).
  - 11.3 "Year in review" card on the dashboard under the events; it follows the dashboard's trainer picker (no second trainer picker). Year picker lists only years with ≥ 30 covered days (`reviewYears`, `MIN_YEAR_DAYS`), newest first; with none, it says what's needed. `yearSummary` now also returns `daysInYear`.
  - Test setup: `HTMLCanvasElement.prototype.getContext` returns null (jsdom has no 2D canvas); the section then skips drawing.
- 2026-12-06 — Phase 12 shelved (user's call). The user's medal screenshots are the Medals grid (3 overlapping screens): icons, tier ring colours and progress bars, no text. From the grid only a tier tally (by ring colour; no bar = maxed) and rough bar fill could be read: no medal names (would mean matching the game's icon art) and no values, so no next-tier ETA, plus the overlapping screens would need stitching. Detail screens (tap a medal) have the text but are too much effort to collect. Moved to Later / ideas; the grid screenshots (IMG_2014–2016) moved to `fixtures/medal-grid/` (gitignored, outside the fixture test).
