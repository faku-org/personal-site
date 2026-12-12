/**
 * Screenshots of every stop for design review, in both themes, desktop 1440×900 and mobile 390×844.
 *
 * Needs the build served (`bun run build && bun run preview`, http://localhost:4321).
 * Env: SHOTS_URL (base), SHOTS_DIR (output folder), SHOTS_ONLY (comma list of paths),
 * SHOTS_THEMES (default "night,ice"), SHOTS_FULL=1 for full-page shots, AXE_CHANNEL (default msedge).
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const base = (process.env.SHOTS_URL ?? 'http://localhost:4321').replace(/\/$/, '')
const dir = process.env.SHOTS_DIR ?? 'shots'
const channel = process.env.AXE_CHANNEL ?? 'msedge'
const themes = (process.env.SHOTS_THEMES ?? 'night,ice').split(',')
const full = process.env.SHOTS_FULL === '1'
const paths = process.env.SHOTS_ONLY?.split(',') ?? [
  '/',
  '/sobre-mi/',
  '/blog/',
  '/blog/example-post/',
  '/wefaber/',
  '/ohmy/',
  '/eternum/',
  '/en-pausa/',
  '/roadmap/',
  '/roadmap/jobit/',
  '/contacto/',
  '/investors/',
  '/en/',
  '/404.html',
]
const viewports = [
  ['desktop', 1440, 900],
  ['mobile', 390, 844],
] as const

mkdirSync(dir, { recursive: true })
const browser = await chromium.launch(channel === 'chromium' ? {} : { channel })
for (const theme of themes) {
  for (const [name, width, height] of viewports) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    })
    await context.addInitScript((t) => localStorage.setItem('faku-theme', t), theme)
    const page = await context.newPage()
    for (const path of paths) {
      await page.goto(base + path, { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      const slug = path.replace(/^\/|\/$/g, '').replace(/[/.]/g, '_') || 'home'
      await page.screenshot({ path: join(dir, `${theme}-${name}-${slug}.png`), fullPage: full })
    }
    // The route map, open.
    if (paths.includes('/sobre-mi/')) {
      await page.goto(`${base}/sobre-mi/`, { waitUntil: 'networkidle' })
      await page.locator('[data-map-open]').first().click()
      await page.waitForTimeout(150)
      await page.screenshot({ path: join(dir, `${theme}-${name}-map.png`) })
    }
    await context.close()
  }
}
await browser.close()
console.log(`shots in ${dir}`)
