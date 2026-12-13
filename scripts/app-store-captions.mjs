// Captioned App Store screenshots: each shot from docs/app-store/screenshots/ (run app-store-shots.mjs first) under a
// short headline, in the order that sells the game, into docs/app-store/screenshots-captioned/ (6.9", 1320 × 2868,
// RGB). Store visitors read these headlines far more than the description. Usage: node scripts/app-store-captions.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SRC = path.join(ROOT, 'docs/app-store/screenshots'), OUT = path.join(ROOT, 'docs/app-store/screenshots-captioned')
const FONT = path.join(ROOT, 'web/node_modules/@fontsource/oswald/files/oswald-latin-600-normal.woff2')
const SHOTS = [
  ['06-territory', 'Take the city', 'one block at a time'],
  ['05-fight', 'See your odds', 'before you swing'],
  ['04-market', 'Trade product', 'with real players'],
  ['03-economy', 'Grow it. Move it.', 'Defend it.'],
  ['07-crew', 'Build a crew', 'and hold your turf'],
  ['01-home', 'The city keeps moving', "while you're away"],
  ['02-actions', 'Thirty-plus jobs', 'and rare gear to find'],
  ['08-profile', 'Stack your rep', 'and your record'],
]
fs.mkdirSync(OUT, { recursive: true })
const font = fs.readFileSync(FONT).toString('base64')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 })
for (const [i, [file, top, bottom]] of SHOTS.entries()) {
  const shot = fs.readFileSync(path.join(SRC, `${file}.png`)).toString('base64')
  await page.setContent(`<!doctype html><html><head><style>
    @font-face { font-family: Oswald; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 600; }
    html, body { margin: 0; width: 1320px; height: 2868px; overflow: hidden; }
    body { background: radial-gradient(120% 60% at 50% 0%, #17292c 0%, #0a1214 60%); font-family: Oswald, sans-serif; color: #f2e8d5; }
    h1 { position: absolute; top: 150px; left: 0; right: 0; margin: 0; text-align: center; text-transform: uppercase;
         font-size: 118px; line-height: 1.08; letter-spacing: 2px; font-weight: 600; }
    h1 span { display: block; color: #ffc46b; }
    img { position: absolute; left: 50%; top: 520px; height: 2240px; transform: translateX(-50%); border-radius: 64px;
          box-shadow: 0 0 0 10px #22363a, 0 40px 120px rgba(0,0,0,.6); }
  </style></head><body><h1>${top}<span>${bottom}</span></h1><img src="data:image/png;base64,${shot}"></body></html>`)
  await page.evaluate(() => document.fonts.ready)
  const out = path.join(OUT, `${String(i + 1).padStart(2, '0')}-${file.slice(3)}.png`)
  await page.screenshot({ path: out, type: 'png', omitBackground: false })
  console.log(path.relative(ROOT, out))
}
await browser.close()
