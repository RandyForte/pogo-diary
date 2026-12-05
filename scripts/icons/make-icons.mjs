// Render the app icons in public/icons/ from scripts/icons/icon.svg. Run by hand after changing the SVG
// (needs `rsvg-convert`, e.g. `brew install librsvg`); the PNGs are committed, so builds don't need it.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '..', '..', 'public', 'icons')
const square = fs.readFileSync(path.join(here, 'icon.svg'), 'utf8')
// "any" icons: rounded corners, transparent outside (the platform doesn't mask them)
const rounded = square.replace('<rect width="512" height="512"', '<rect width="512" height="512" rx="112"')

const render = (svg, size, name) => {
  const tmp = path.join(out, `.${name}.svg`)
  fs.writeFileSync(tmp, svg)
  execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', path.join(out, name), tmp])
  fs.rmSync(tmp)
}

fs.mkdirSync(out, { recursive: true })
render(rounded, 192, 'icon-192.png')
render(rounded, 512, 'icon-512.png')
render(square, 512, 'icon-maskable-512.png') // full bleed; Android crops it to its own shape
render(square, 180, 'apple-touch-icon.png') // iOS rounds the corners itself and wants no transparency
render(rounded, 32, 'favicon-32.png')
fs.writeFileSync(path.join(out, 'icon.svg'), rounded)
console.log(`Icons written to ${path.relative(process.cwd(), out)}/`)
