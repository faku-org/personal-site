// Atmosphere + lensing verification: shots + GPU ms per scene (tier Alta, 1280x720).
// Usage: MODE=before|after bun verify-atmo.ts <outDir>   (preview server must be running on :4173)
// MODE=before skips the sunset hook (it does not exist before the per-ray lensing change).
// Shots:
//   <scene>-t30 / saturno-t116 / <planet>-sunbehind     full frame, DSF 1
//   pulsar-t30, pulsar-crop2x                            full frame + 2x crop next to the star
//   tierra-t30, tierra-limb-crop2x, tierra-seq-N         Earth limb crop + 3 s sequence (0.5 s apart)
//   sunset-<body> (+ -crop2x)                            Sun right behind the limb (after only)
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const url = process.env.URL ?? 'http://localhost:4173/'
const dir = process.argv[2] ?? 'E:/Proyectos/_scratch/scene-v3-shots/after'
const MODE = process.env.MODE ?? 'after'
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

async function open(dsf: number, hideHud: boolean) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: dsf,
  })
  await ctx.addInitScript(
    (p) => localStorage.setItem('sun-ftl:settings:v1', JSON.stringify(p)),
    preset,
  )
  const page = await ctx.newPage()
  page.on('console', (m) => m.type() === 'error' && logs.push(m.text()))
  page.on('pageerror', (e) => logs.push(e.message))
  await page.goto(url)
  await page.waitForFunction(
    () => (window as any).__spike?.ready === true && (window as any).__spike.stats().earthReady,
    undefined,
    { timeout: 60000 },
  )
  if (hideHud) await page.addStyleTag({ content: '#hud{display:none !important}' })
  return page
}
const logs: string[] = []

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

type Page = Awaited<ReturnType<typeof open>>
type Clip = { x: number; y: number; width: number; height: number }

async function setup(page: Page, id: string, t: number) {
  await page.evaluate((s: string) => (window as any).__spike.setScene(s), id)
  await page.waitForTimeout(1800)
  await page.evaluate((tt: number) => (window as any).__spike.setTime(tt), t)
  await page.waitForTimeout(600)
}

const gpuTable: Record<string, number> = {}
async function shot(
  page: Page,
  id: string,
  t: number,
  name: string,
  opts: { gpu?: boolean; clip?: Clip } = {},
) {
  await setup(page, id, t)
  await page.screenshot({ path: `${dir}/${name}.png`, clip: opts.clip })
  let gpu = -1
  if (opts.gpu) {
    const samples: number[] = []
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(700)
      const s = await page.evaluate(() => (window as any).__spike.stats())
      if (s.gpuMs >= 0) samples.push(s.gpuMs)
    }
    gpu = samples.length ? median(samples) : -1
    gpuTable[`${id}@${t}`] = gpu
    console.log(`GPU ${id} @t=${t}: ${gpu.toFixed(2)} ms`)
  }
  console.log('shot', name)
}

// Sun behind the planet: camera azimuth 0.85 + 0.045*t aligns opposite SUN_DIR at t ~= 74.5.
const SUN_BEHIND_T = 74.5

// --- DSF 1: full frames + GPU ms ---------------------------------------------
const p1 = await open(1, false)
await shot(p1, 'sol', 30, 'sol-t30', { gpu: true })
await shot(p1, 'pulsar', 30, 'pulsar-t30', { gpu: true })
await shot(p1, 'tierra', 30, 'tierra-t30', { gpu: true })
await shot(p1, 'luna', 30, 'luna-t30', { gpu: true })
await shot(p1, 'marte', 30, 'marte-t30', { gpu: true })
await shot(p1, 'jupiter', 30, 'jupiter-t30', { gpu: true })
await shot(p1, 'saturno', 116, 'saturno-t116', { gpu: true })
await shot(p1, 'neptuno', 30, 'neptuno-t30', { gpu: true })
await shot(p1, 'ftl', 30, 'ftl-t30', { gpu: true })
for (const b of ['marte', 'jupiter', 'saturno', 'neptuno'])
  await shot(p1, b, SUN_BEHIND_T, `${b}-sunbehind`)
await p1.context().close()

// --- DSF 2: crops, Earth sequence, sunsets -------------------------------------
const p2 = await open(2, true)
// Pulsar: 2x crop next to the star (field lines + starfield near the limb).
await shot(p2, 'pulsar', 30, 'pulsar-crop2x', {
  clip: { x: 440, y: 190, width: 400, height: 340 },
})
// Earth limb: crop + a 3 s sequence (frames 0.5 s apart, same crop).
const earthClip: Clip = { x: 640, y: 120, width: 240, height: 300 }
await setup(p2, 'tierra', 30)
await p2.screenshot({ path: `${dir}/tierra-limb-crop2x.png`, clip: earthClip })
for (let i = 0; i < 7; i++) {
  await p2.screenshot({ path: `${dir}/tierra-seq-${i}.png`, clip: earthClip })
  await p2.waitForTimeout(500)
}
console.log('shot tierra-seq-0..6')

if (MODE !== 'before') {
  for (const b of ['tierra', 'marte', 'jupiter', 'saturno', 'neptuno']) {
    await p2.evaluate((s: string) => (window as any).__spike.setScene(s), b)
    await p2.waitForTimeout(1800)
    await p2.evaluate((s: string) => (window as any).__spike.sunset(s), b)
    await p2.waitForTimeout(900)
    await p2.screenshot({ path: `${dir}/sunset-${b}.png` })
    console.log('shot sunset-' + b)
    if (b === 'tierra') {
      // Scintillation sequence on the setting Sun, 3 s.
      for (let i = 0; i < 7; i++) {
        await p2.screenshot({ path: `${dir}/sunset-tierra-seq-${i}.png` })
        await p2.waitForTimeout(500)
      }
    }
    await p2.evaluate(() => (window as any).__spike.sunset(null))
  }
}
await p2.context().close()

writeFileSync(`${dir}/gpu.json`, JSON.stringify(gpuTable, null, 2))
if (logs.length) console.log('errors:', logs.slice(0, 5))
await browser.close()
console.log('done', dir)
