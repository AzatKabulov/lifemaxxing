// The first page has to stay under 350 kB zipped: everything index.html loads right away, plus the main font.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const LIMIT = 350_000
const dist = 'apps/web/dist'
const html = readFileSync(join(dist, 'index.html'))

const first = [...html.toString().matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])
const font = readdirSync(join(dist, 'assets')).filter((f) => /^outfit-latin-wght.*\.woff2$/.test(f))

const sizes = [
  ['index.html', gzipSync(html).length],
  ...first.map((f) => [f, gzipSync(readFileSync(join(dist, f))).length]),
  ...font.map((f) => [f, readFileSync(join(dist, 'assets', f)).length]),
]
const total = sizes.reduce((sum, [, size]) => sum + size, 0)

for (const [name, size] of sizes) console.log(`${(size / 1000).toFixed(1).padStart(7)} kB  ${name}`)
console.log(`${(total / 1000).toFixed(1).padStart(7)} kB  in total, the limit is ${LIMIT / 1000} kB`)
if (first.length === 0 || font.length === 0) {
  console.error('Could not find the scripts or the font in the build.')
  process.exit(1)
}
if (total > LIMIT) {
  console.error('The first page is too big.')
  process.exit(1)
}

// The made-up server and the made-up day are only for the tests and for trying things out.
const demo = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js') && readFileSync(join(dist, 'assets', f), 'utf8').includes('twin-off'))
if (demo.length > 0) {
  console.error(`The demo got into the real site: ${demo.join(', ')}`)
  process.exit(1)
}
