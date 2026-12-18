// Playwright capture + FPS/GPU measurement against `vite preview` (production build).
// Usage: bun measure.ts [uncapped]   (uncapped removes the vsync/frame-rate limit)
// Writes shots/v2/<scene>-<w>x<h>-<tag>.png and jump frames.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const uncapped = process.argv.includes('uncapped')
const url = process.env.URL ?? 'http://localhost:4173/'
const sizes: [number, number][] = [
  [1920, 1080],
  [1280, 720],
]
const tag = uncapped ? 'uncapped' : 'vsync'
const dir = 'shots/v2'
mkdirSync(dir, { recursive: true })

const args = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--ignore-gpu-blocklist',
  '--enable-webgpu-developer-features',
]
if (uncapped) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync')

const browser = await chromium.launch({
  channel: process.env.CHANNEL ?? 'msedge',
  headless: false,
  args,
})
const results: Record<string, unknown>[] = []
const scenes = [
  ['sol', 'Sol'],
  ['pulsar', 'Púlsar'],
  ['tierra', 'Tierra'],
  ['ftl', 'Salto FTL'],
] as const

for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const logs: string[] = []
  page.on(
    'console',
    (m) =>
      (m.type() === 'error' || m.type() === 'warning') && logs.push(`${m.type()}: ${m.text()}`),
  )
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
  await page.goto(url)
  const ok = await page
    .waitForFunction(
      () => (window as any).__spike?.ready === true && (window as any).__spike.stats().earthReady,
      undefined,
      { timeout: 60000 },
    )
    .then(() => true)
    .catch(() => false)
  if (!ok) {
    console.log(`[${w}x${h}] page not ready. logs:`, logs)
    await ctx.close()
    continue
  }
  for (const [id, label] of scenes) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.waitForTimeout(1200)
    if (id === 'ftl') await page.evaluate(() => (window as any).__spike.setVelocity(0.85))
    if (id === 'sol') await page.evaluate(() => (window as any).__spike.setTime(8.4))
    await page.waitForTimeout(4000)
    const s = await page.evaluate(() => (window as any).__spike.stats())
    await page.screenshot({ path: `${dir}/${id}-${w}x${h}-${tag}.png` })
    results.push({
      tag,
      size: `${w}x${h}`,
      scene: id,
      fps: +s.fps.toFixed(1),
      ms: +s.ms.toFixed(2),
      gpuMs: +s.gpuMs.toFixed(2),
      canvas: s.size.join('x'),
    })
    console.log(
      `[${tag} ${w}x${h}] ${id}: ${s.fps.toFixed(1)} fps, ${s.ms.toFixed(2)} ms/frame, GPU ${s.gpuMs.toFixed(2)} ms, canvas ${s.size.join('x')}`,
    )
    if (process.env.SPANS) console.log(JSON.stringify(s.spans))
    if (id === 'ftl') await page.evaluate(() => (window as any).__spike.setVelocity(0))
  }

  // Jump from the Sun: sample frames mid-flight (incl. the exit bloom).
  await page.getByRole('button', { name: 'Sol', exact: true }).click()
  await page.waitForTimeout(1500)
  // The transition clock is pinned per sample (a 1080p screenshot takes longer
  // than the gaps between samples); fps is measured during a free-running jump.
  await page.evaluate(() => (window as any).__spike.jump())
  const fps: number[] = []
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(450)
    fps.push((await page.evaluate(() => (window as any).__spike.stats().fps)) as number)
  }
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Sol', exact: true }).click()
  await page.waitForTimeout(1500)
  await page.evaluate(() => (window as any).__spike.jump())
  for (const at of [0.35, 0.9, 1.3, 2.15, 2.3, 2.42]) {
    await page.evaluate((u) => (window as any).__spike.freezeTransition(u), at)
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${dir}/jump-${at.toFixed(2)}-${w}x${h}-${tag}.png` })
  }
  await page.evaluate(() => (window as any).__spike.freezeTransition(undefined))
  console.log(
    `[${tag} ${w}x${h}] fps sampled during jump:`,
    fps.map((x) => x.toFixed(0)).join(', '),
  )
  if (logs.length) console.log('browser logs:', [...new Set(logs)].slice(0, 6))
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(results))
