// Serves dist/ the way GitHub Pages does: under the project base path and with real 404s.
// (`vite preview` answers a missing file with index.html and status 200, which hides broken links.)
// POST /__redeploy makes sw.js differ by a comment, as every new deployment does.
// POST /__redeploy?broken deploys a release whose script is missing, so that the app cannot start.
// Usage: node scripts/serve-dist.mjs <base> <port> [dist-dir]
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [base = '/', port = '4173', dist = fileURLToPath(new URL('../dist', import.meta.url))] = process.argv.slice(2)
const root = resolve(dist) + '/'
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.gz': 'application/gzip',
}
let deploys = 0, broken = false
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost'), path = decodeURIComponent(url.pathname)
  if (req.method === 'POST' && path === '/__redeploy') {
    broken = url.searchParams.has('broken')
    return void res.end(String(++deploys))
  }
  const file = normalize(join(root, path.startsWith(base) ? path.slice(base.length) || 'index.html' : 'outside-the-base-path'))
  const body = file.startsWith(root) ? await readFile(file).catch(() => null) : null
  if (body === null) return void res.writeHead(404, { 'content-type': 'text/html' }).end('404')
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' })
  if (path === `${base}sw.js` && deploys > 0) {
    // The revision decides whether the service worker fetches index.html again.
    const text = body.toString().replace(/(index\.html["'`],revision:["'`])/, broken ? '$1broken' : '$1')
    return void res.end(`${text}\n// deploy ${deploys}`)
  }
  res.end(broken && extname(file) === '.html' ? body.toString().replace(/assets\/index-/, 'assets/missing-') : body)
}).listen(Number(port), () => console.log(`serving ${root} at http://localhost:${port}${base}`))
