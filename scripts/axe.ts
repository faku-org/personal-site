/**
 * axe-core (WCAG 2.2 AA) over every page of the journey: both languages, `night` and `ice`, desktop
 * 1440×900 and mobile 390×844, reduced motion emulated and transitions off. The route map is audited
 * open as well. Contrast checks axe leaves "to review" (text over the glass bar, orbs) are measured
 * from pixels, like faku-design's lab script.
 *
 * Needs the build served: `bun run build && bun run preview` (http://localhost:4321).
 * Env: AXE_URL (base), AXE_CHANNEL (default msedge; `chrome`, or `chromium` for Playwright's own),
 * AXE_ONLY (comma list of paths), AXE_VERBOSE=1.
 */
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, type Page } from 'playwright-core'

const base = (process.env.AXE_URL ?? 'http://localhost:4321').replace(/\/$/, '')
const channel = process.env.AXE_CHANNEL ?? 'msedge'
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const VIEWPORTS = [
  ['desktop', 1440, 900],
  ['mobile', 390, 844],
] as const
const PATHS = process.env.AXE_ONLY?.split(',') ?? [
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
  '/en/about/',
  '/en/blog/',
  '/en/blog/example-post/',
  '/en/wefaber/',
  '/en/ohmy/',
  '/en/eternum/',
  '/en/on-hold/',
  '/en/roadmap/',
  '/en/roadmap/learnit/',
  '/en/contact/',
  '/en/investors/',
  '/404.html',
]

const browser = await chromium.launch(channel === 'chromium' ? {} : { channel })
let failed = 0
let audits = 0

for (const theme of ['night', 'ice'] as const) {
  for (const [name, width, height] of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
    })
    await context.addInitScript((t) => localStorage.setItem('faku-theme', t), theme)
    const page = await context.newPage()
    for (const path of PATHS) {
      await load(page, base + path)
      failed += await audit(page, `${theme} ${name} ${path}`)
    }
    // The route map, open (it is a modal: only it is audited).
    await load(page, `${base}/sobre-mi/`)
    await page.locator('[data-map-open]').first().click()
    await page.locator('dialog#mapa[open]').waitFor()
    failed += await audit(page, `${theme} ${name} map`, 'dialog#mapa')
    await context.close()
  }
}
await browser.close()
console.log(`\n${audits} audits, ${failed} failures`)
process.exit(failed > 0 ? 1 : 0)

async function load(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important; animation: none !important; }',
  })
  await page.evaluate(() => document.fonts.ready)
}

async function audit(page: Page, label: string, include?: string): Promise<number> {
  audits++
  const builder = new AxeBuilder({ page }).withTags(TAGS)
  if (include) builder.include(include)
  const result = await builder.analyze()
  let bad = result.violations.length
  const nodes = result.violations.reduce((n, v) => n + v.nodes.length, 0)
  for (const v of result.violations) {
    console.log(`  [${v.impact}] ${v.id}: ${v.help}`)
    for (const node of v.nodes.slice(0, 5)) {
      console.log(`    ${node.target.join(' ')}`)
      console.log(`      ${node.failureSummary?.split('\n').join(' ')}`)
    }
  }
  const review = result.incomplete.find((i) => i.id === 'color-contrast')
  let measured = 0
  for (const node of review?.nodes ?? []) {
    const selector = node.target.join(' ')
    const probe = await measureContrast(page, selector)
    if (!probe) continue
    measured++
    const large = probe.size >= 24 || (probe.size >= 18.66 && probe.bold)
    const min = large ? 3 : 4.5
    const ok = probe.ratio >= min
    if (!ok) bad++
    if (!ok || process.env.AXE_VERBOSE)
      console.log(
        `  ${ok ? 'measured' : 'FAIL'} ${probe.ratio.toFixed(2)}:1 (min ${min}) ${selector}`,
      )
  }
  console.log(
    `${bad === 0 ? 'ok  ' : 'FAIL'} ${label}: ${result.violations.length} violations (${nodes} nodes), ${result.passes.length} pass, ${measured} measured`,
  )
  return bad
}

/**
 * axe cannot read backgrounds painted by pseudo-elements, glass or orbs. Hide the text, screenshot its
 * box, and compare the text colour with the pixels right under its glyphs (5th percentile).
 */
async function measureContrast(
  page: Page,
  selector: string,
): Promise<{ ratio: number; size: number; bold: boolean } | null> {
  const el = page.locator(selector).first()
  if (!(await el.isVisible())) return null
  // Centre it: the fixed journey bar would otherwise sit over elements near the bottom edge.
  await el.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center' }))
  const box = await el.boundingBox()
  if (!box || box.width < 1 || box.height < 1) return null
  const withText = await el.screenshot()
  const info = await el.evaluate((node) => {
    const cs = getComputedStyle(node)
    const color = cs.color
    const size = parseFloat(cs.fontSize)
    const bold = Number(cs.fontWeight) >= 700
    node.setAttribute('data-axe-style', node.getAttribute('style') ?? '')
    ;(node as HTMLElement).style.setProperty('color', 'transparent', 'important')
    for (const child of node.querySelectorAll<HTMLElement>('*'))
      child.style.setProperty('color', 'transparent', 'important')
    return { color, size, bold }
  })
  const bare = await el.screenshot()
  await el.evaluate((node) => {
    node.setAttribute('style', node.getAttribute('data-axe-style') ?? '')
    node.removeAttribute('data-axe-style')
    for (const child of node.querySelectorAll<HTMLElement>('*')) child.style.removeProperty('color')
  })
  const ratio = await page.evaluate(
    async ({ text, bg, color }) => {
      const load = async (data: string) => {
        const img = new Image()
        img.src = `data:image/png;base64,${data}`
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('no 2d context')
        ctx.drawImage(img, 0, 0)
        return ctx.getImageData(0, 0, img.width, img.height).data
      }
      const a = await load(text)
      const b = await load(bg)
      const lin = (v: number) => {
        const c = v / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      const lum = (r: number, g: number, bl: number) =>
        0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl)
      const [r, g, bl] = (color.match(/[\d.]+/g) ?? []).map(Number)
      const lt = lum(r, g, bl)
      const ratios: number[] = []
      for (let i = 0; i < Math.min(a.length, b.length); i += 4) {
        const diff =
          Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
        if (diff < 24) continue
        const lb = lum(b[i], b[i + 1], b[i + 2])
        ratios.push((Math.max(lt, lb) + 0.05) / (Math.min(lt, lb) + 0.05))
      }
      if (!ratios.length) return Number.POSITIVE_INFINITY
      ratios.sort((x, y) => x - y)
      return ratios[Math.floor(ratios.length * 0.05)] ?? 0
    },
    { text: withText.toString('base64'), bg: bare.toString('base64'), color: info.color },
  )
  return { ratio, size: info.size, bold: info.bold }
}
