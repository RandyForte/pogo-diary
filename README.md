# PoGo Diary

An unofficial fan tool for Pokémon GO players to track their stats over time.

**Live:** https://randyforte.github.io/pogo-diary/

Upload Pokémon GO profile screenshots → the app reads them in your browser (OCR) → a personal stats diary: lifetime
per-day averages, change between uploads, best and slowest periods, and charts. There is no backend: screenshots are
read on your device and snapshots are stored only in your browser (export a backup from **Settings & data**).

## Features
- Add several screenshots at once, paste one, or drag them onto the page
- OCR in the browser (Tesseract.js), with the values shown in a form to check before saving
- Snapshots grouped by trainer (alt accounts supported), with sanity warnings for likely misreads
- Dashboard: totals, lifetime per-day rates, "since last upload", per-metric charts, next-level estimate
- Export / import backups; km or miles; month-first or day-first screenshot dates

## Development
```sh
npm install
npm run dev        # http://localhost:3000
npm run test:run   # unit + component tests
npm run build      # production build in dist/ (served from /pogo-diary/)
npm run preview    # serve the build locally
```

OCR fixtures live in `fixtures/` (`<name>.png|jpg` + `<name>.expected.json`). After adding one, or changing
preprocessing or Tesseract settings:
```sh
npm run dump-ocr      # saves fixtures/<name>.ocr.json, used by the tests
npm run compare-ocr   # scores preprocessing pipelines against the fixtures
```

Tesseract's worker, WASM core and English language data are copied from `node_modules` into `public/tesseract/` before
`dev` and `build`, so the site makes no CDN requests.

## Deployment
Every push to `main` runs `.github/workflows/deploy.yml`: type-check, tests, build, then publish to GitHub Pages.

## Disclaimer
PoGo Diary is an unofficial fan tool. It is not affiliated with, endorsed or sponsored by Niantic, Scopely, Nintendo,
The Pokémon Company or Game Freak. Pokémon and Pokémon GO are trademarks of their respective owners.
