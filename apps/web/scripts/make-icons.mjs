// Draws the app icons and the link preview into public/. Only needed when favicon.svg changes.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const out = fileURLToPath(new URL('../public', import.meta.url)), svg = readFileSync(out + '/favicon.svg', 'utf8')
const square = svg.replace('rx="14"', 'rx="0"') // the phone cuts its own corners
const b = await chromium.launch(), p = await b.newPage()
for (const [name, size, art] of [['icon-192', 192, square], ['icon-512', 512, square], ['apple-touch-icon', 180, square]]) {
  await p.setViewportSize({ width: size, height: size })
  await p.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${art}`)
  await p.screenshot({ path: `${out}/${name}.png` })
}
await p.setViewportSize({ width: 1200, height: 630 })
const t = (s, c) => [...s].map((ch, i) => `<i class=c${c[i]}>${ch}</i>`).join('')
await p.setContent(`<style>*{margin:0;box-sizing:border-box}body{background:#0e1014;color:#f1f3f7;font:600 40px system-ui,Roboto,"Noto Sans",sans-serif;height:630px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px}div{display:flex;gap:14px}i{font-style:normal;width:120px;height:120px;border-radius:20px;display:grid;place-items:center;font-size:66px;font-weight:700}.c0{background:#3d4453;color:#dfe4ec}.c1{background:#f0b429;color:#221a02}.c2{background:#1a7d41}p{max-width:1000px;text-align:center;line-height:1.35}</style><div>${t('СЛОВО', '01020')}</div><div>${t('ОТВЕТ', '22222')}</div><p>wordsolv — подсказывает лучшее слово<br>в «Квордли», «Вордли» и Contexto</p>`)
await p.screenshot({ path: `${out}/preview.png` })
await b.close()
