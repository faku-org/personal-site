// Temporary v3 verification: pulsar (motion, tilts, disk) + planets + GPU per scene.
import { mkdirSync } from 'node:fs'
import { VIEWPORT, launchBrowser, makePreset, openScenePage, sequence } from './tools/verify-kit'

const dir = 'shots/v3'
mkdirSync(dir, { recursive: true })
const browser = await launchBrowser()

async function open(
  pulsarPatch: Record<string, unknown> = {},
  w = VIEWPORT.width,
  h = VIEWPORT.height,
) {
  return openScenePage(browser, {
    preset: makePreset({ pulsar: pulsarPatch }),
    viewport: { width: w, height: h },
    dsf: 1,
  })
}

const click = async (page: any, label: string) => {
  await page.getByRole('button', { name: label, exact: true }).click()
  await page.waitForTimeout(1600)
}
const shotAt = async (page: any, t: number, name: string) => {
  await page.evaluate((tt: number) => (window as any).__spike.setTime(tt), t)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${dir}/${name}.png` })
  console.log('shot', name)
}

// --- Pulsar ---
{
  const { ctx, page, logs } = await open()
  await click(page, 'Púlsar')
  await shotAt(page, 3, 'pulsar-t03')
  await shotAt(page, 8, 'pulsar-t08') // +5 s: Voronoi must have boiled on
  await ctx.close()
  console.log('pulsar default errors:', logs.slice(0, 3))
}
await sequence(
  [
    ['pulsar-tiltx90', { axisTiltX: 90 }],
    ['pulsar-tilty90', { axisTiltY: 90 }],
    ['pulsar-disk-off', { disk: false }],
    ['pulsar-dorado', { tempK: 5800 }],
  ] as const,
  async ([name, patch]) => {
    const { ctx, page, logs } = await open(patch)
    await click(page, 'Púlsar')
    await shotAt(page, 3.4, name)
    if (logs.length) console.log(name, 'errors:', logs.slice(0, 3))
    await ctx.close()
  },
)

// --- Planets at 1280x720 ---
const planets: [string, string][] = [
  ['Luna', 'luna'],
  ['Marte', 'marte'],
  ['Júpiter', 'jupiter'],
  ['Saturno', 'saturno'],
  ['Neptuno', 'neptuno'],
]
{
  const { ctx, page, logs } = await open({}, 1280, 720)
  await sequence(planets, async ([label, id]) => {
    await click(page, label)
    await shotAt(page, 4, `planet-${id}-1280`)
  })
  if (logs.length) console.log('planet errors:', logs.slice(0, 3))
  await ctx.close()
}

// --- Luna + Saturno at 1920x1080, then GPU per scene at 1080p ---
{
  const { ctx, page, logs } = await open({}, 1920, 1080)
  await click(page, 'Luna')
  await shotAt(page, 4, 'planet-luna-1920')
  await click(page, 'Saturno')
  await shotAt(page, 4, 'planet-saturno-1920')
  const scenes: [string, string][] = [
    ['Sol', 'sol'],
    ['Púlsar', 'pulsar'],
    ['Tierra', 'tierra'],
    ['Luna', 'luna'],
    ['Marte', 'marte'],
    ['Júpiter', 'jupiter'],
    ['Saturno', 'saturno'],
    ['Neptuno', 'neptuno'],
    ['Salto FTL', 'ftl'],
  ]
  await sequence(scenes, async ([label, id]) => {
    await click(page, label)
    if (id === 'sol') await page.evaluate(() => (window as any).__spike.setTime(9))
    if (id === 'ftl') await page.evaluate(() => (window as any).__spike.setVelocity(0.85))
    await page.waitForTimeout(3500)
    const s = await page.evaluate(() => (window as any).__spike.stats())
    console.log(
      `GPU ${id}: ${s.gpuMs.toFixed(2)} ms (canvas ${s.size.join('x')}, fps ${s.fps.toFixed(0)})`,
    )
    if (id === 'ftl') await page.evaluate(() => (window as any).__spike.setVelocity(0))
  })
  if (logs.length) console.log('1080p errors:', logs.slice(0, 3))
  await ctx.close()
}

await browser.close()
console.log('done')
