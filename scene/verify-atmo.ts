// Atmosphere verification: before/after shots + GPU ms per planet scene (tier Alta, 1280x720).
// Usage: bun verify-atmo.ts <outDir>   (preview server must be running on :4173)
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const url = process.env.URL ?? 'http://localhost:4173/'
const dir = process.argv[2] ?? 'E:/Proyectos/_scratch/scene-atmo-shots/after'
mkdirSync(dir, { recursive: true })
const args = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--ignore-gpu-blocklist',
  '--enable-webgpu-developer-features',
]
const browser = await chromium.launch({ channel: 'msedge', headless: false, args })

const preset = {
  v: 1,
  quality: 'alta',
  effects: { glow: null, haze: null, particles: null },
  motion: { mode: 'system', skipTravel: false },
  pulsar: {
    tempK: 54000,
    axisTiltX: 20,
    axisTiltY: 18,
    spinPeriod: 1.25,
    disk: true,
    diskIntensity: 40,
  },
  sound: { enabled: false, volume: 60 },
  scene3d: true,
}

const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
})
await ctx.addInitScript(
  (p) => localStorage.setItem('sun-ftl:settings:v1', JSON.stringify(p)),
  preset,
)
const page = await ctx.newPage()
const logs: string[] = []
page.on('console', (m) => m.type() === 'error' && logs.push(m.text()))
page.on('pageerror', (e) => logs.push(e.message))
await page.goto(url)
await page.waitForFunction(
  () => (window as any).__spike?.ready === true && (window as any).__spike.stats().earthReady,
  undefined,
  { timeout: 60000 },
)

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

async function shot(id: string, t: number, name: string, measureGpu = false) {
  await page.evaluate((s: string) => (window as any).__spike.setScene(s), id)
  await page.waitForTimeout(1800)
  await page.evaluate((tt: number) => (window as any).__spike.setTime(tt), t)
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${dir}/${name}.png` })
  let gpu = -1
  if (measureGpu) {
    const samples: number[] = []
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(700)
      const s = await page.evaluate(() => (window as any).__spike.stats())
      if (s.gpuMs >= 0) samples.push(s.gpuMs)
    }
    gpu = samples.length ? median(samples) : -1
    console.log(
      `GPU ${id} @t=${t}: ${gpu.toFixed(2)} ms (samples ${samples.map((x) => x.toFixed(2)).join(', ')})`,
    )
  }
  console.log('shot', name, gpu >= 0 ? `${gpu.toFixed(2)}ms` : '')
  return gpu
}

// Sun behind the planet: camera azimuth 0.85 + 0.045*t aligns opposite SUN_DIR at t ~= 74.5.
const SUN_BEHIND_T = 74.5

await shot('luna', 30, 'luna-t30', true)
await shot('marte', 30, 'marte-t30', true)
await shot('jupiter', 30, 'jupiter-t30', true)
await shot('saturno', 116, 'saturno-t116', true)
await shot('neptuno', 30, 'neptuno-t30', true)

await shot('marte', SUN_BEHIND_T, 'marte-sunbehind')
await shot('jupiter', SUN_BEHIND_T, 'jupiter-sunbehind')
await shot('saturno', SUN_BEHIND_T, 'saturno-sunbehind')
await shot('neptuno', SUN_BEHIND_T, 'neptuno-sunbehind')

if (logs.length) console.log('errors:', logs.slice(0, 5))
await browser.close()
console.log('done', dir)
