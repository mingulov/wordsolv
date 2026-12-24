// Copies dictionary assets + SOURCES.md from solver-core into public/dict/.
import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dict = join(here, '..', '..', '..', 'packages', 'solver-core', 'dict')
const out = join(here, '..', 'public', 'dict')
rmSync(out, { recursive: true, force: true }) // no leftovers of older releases
mkdirSync(out, { recursive: true })
let n = 0
for (const f of readdirSync(join(dict, 'assets'))) {
  copyFileSync(join(dict, 'assets', f), join(out, f))
  n++
}
copyFileSync(join(dict, 'SOURCES.md'), join(out, 'SOURCES.md'))
console.log(`copied ${n} dictionary assets + SOURCES.md to public/dict/`)
