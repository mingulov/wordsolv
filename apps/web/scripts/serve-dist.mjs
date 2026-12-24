// Serves dist/ the way GitHub Pages does: under the project base path and with real 404s.
// (`vite preview` answers a missing file with index.html and status 200, which hides broken links.)
// POST /__redeploy makes sw.js differ by a comment, as every new deployment does.
// POST /__redeploy?broken deploys a release whose script is missing, so that the app cannot start.
// POST /__redeploy?crash deploys a release that only shows the crash page.
// POST /__redeploy?moved deploys docs/moved, the page for the old address after a move.
// Usage: node scripts/serve-dist.mjs <base> <port> [dist-dir]
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [base = '/', port = '4173', dist = fileURLToPath(new URL('../dist', import.meta.url))] = process.argv.slice(2)
const app = resolve(dist) + '/'
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.gz': 'application/gzip',
}
const movedPage = fileURLToPath(new URL('../../../docs/moved/', import.meta.url))
let deploys = 0, broken = false, crash = false, moved = false
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost'), path = decodeURIComponent(url.pathname)
  if (req.method === 'POST' && path === '/__redeploy') {
    broken = url.searchParams.has('broken')
    crash = url.searchParams.has('crash')
    moved = url.searchParams.has('moved')
    return void res.end(String(++deploys))
  }
  const root = moved ? movedPage : app
  const file = normalize(join(root, path.startsWith(base) ? path.slice(base.length) || 'index.html' : 'outside-the-base-path'))
  const body = file.startsWith(root) ? await readFile(file).catch(() => null) : null
  if (body === null) return void res.writeHead(404, { 'content-type': 'text/html' }).end('404')
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' })
  if (path === `${base}sw.js` && deploys > 0 && !moved) {
    // The revision decides whether the service worker fetches index.html again.
    const text = body.toString().replace(/(index\.html["'`],revision:["'`])/, broken ? '$1broken' : crash ? '$1crash' : '$1')
    return void res.end(`${text}\n// deploy ${deploys}`)
  }
  if (extname(file) === '.html' && broken) return void res.end(body.toString().replace(/assets\/index-/, 'assets/missing-'))
  if (extname(file) === '.html' && crash) return void res.end(body.toString().replace('<head>', '<head><script>Object.defineProperty(document.documentElement, "lang", { set() { throw new Error("crash") } })</script>'))
  res.end(body)
}).listen(Number(port), () => console.log(`serving ${app} at http://localhost:${port}${base}`))
