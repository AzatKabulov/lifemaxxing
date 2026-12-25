// Serves the two test copies of the site the way Vercel does: same headers, and every address opens the app.
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { PORT } from './port.ts'

const root = join(import.meta.dirname, '..')
const { headers } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

function serve(copy, port) {
  const folder = join(root, `dist-${copy}`)
  const answer = async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname))
    const file = extname(path) ? join(folder, path) : join(folder, 'index.html')
    for (const rule of headers) {
      if (new RegExp(`^${rule.source}$`).test(path.replaceAll('\\', '/'))) {
        for (const { key, value } of rule.headers) response.setHeader(key, value)
      }
    }
    try {
      const body = await readFile(file)
      response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream')
      response.end(body)
    } catch {
      response.statusCode = 404
      response.end('Not found')
    }
  }
  createServer((request, response) => void answer(request, response)).listen(port)
}

serve('demo', PORT)
serve('login', PORT + 1)
