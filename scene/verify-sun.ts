// Temporary v3 Sun verification: timeline shots, eruption sequence, haze on/off, GPU ms.
import { mkdirSync } from 'node:fs'
import { launchBrowser, makePreset, openScenePage } from './tools/verify-kit'

const dir = 'shots/v3'
mkdirSync(dir, { recursive: true })
const browser = await launchBrowser()

async function openSun(haze: boolean | null) {
  const { ctx, page, logs } = await openScenePage(browser, {
    preset: makePreset({ haze }),
    viewport: { width: 1920, height: 1080 },
    dsf: 1,
  })
  await page.getByRole('button', { name: 'Sol', exact: true }).click()
  await page.waitForTimeout(1800)
  return { ctx, page, logs }
}

const shotAt = async (page: any, t: number, name: string) => {
  await page.evaluate((tt: number) => (window as any).__spike.setTime(tt), t)
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${dir}/${name}.png` })
  console.log('shot', name, 't=', t)
}

const { ctx, page, logs } = await openSun(null)
const cropShot = async (page: any, t: number, name: string) => {
  await page.evaluate((tt: number) => (window as any).__spike.setTime(tt), t)
  await page.waitForTimeout(450)
  await page.screenshot({
    path: `${dir}/${name}.png`,
    clip: { x: 640, y: 220, width: 640, height: 640 },
  })
  console.log('crop', name, 't=', t)
}
await cropShot(page, 20, 'sun-surface-t20-crop')
await cropShot(page, 22, 'sun-surface-t22-crop')
await shotAt(page, 2, 'sun-t02')
await shotAt(page, 20, 'sun-t20')
await shotAt(page, 60, 'sun-t60')
// Eruption at t=17 (ejecting): before / rise+bend / CME expansion.
await shotAt(page, 16.2, 'sun-erupt-before')
await shotAt(page, 18.6, 'sun-erupt-rise')
await shotAt(page, 21.5, 'sun-erupt-cme')
// GPU measure free-running at Alta 1080p.
await page.evaluate(() => (window as any).__spike.setTime(30))
await page.waitForTimeout(5000)
const stats = await page.evaluate(() => (window as any).__spike.stats())
console.log(
  'GPU stats:',
  JSON.stringify({
    fps: stats.fps,
    ms: stats.ms,
    gpuMs: stats.gpuMs,
    size: stats.size,
    spans: stats.spans,
  }),
)
if (logs.length) console.log('page errors:', [...new Set(logs)].slice(0, 5))
await ctx.close()

// Haze off at the same moment as sun-t20 for comparison.
const off = await openSun(false)
await shotAt(off.page, 20, 'sun-haze-off-t20')
await (async () => {
  await off.page.evaluate(() => (window as any).__spike.setTime(20))
  await off.page.waitForTimeout(450)
  await off.page.screenshot({
    path: `${dir}/sun-surface-hazeoff-t20-crop.png`,
    clip: { x: 640, y: 220, width: 640, height: 640 },
  })
  console.log('crop haze-off t20')
})()
await off.ctx.close()

await browser.close()
console.log('done')
