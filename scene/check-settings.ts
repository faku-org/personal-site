// Playwright check for the Ajustes panel + live quality switching, against `vite preview`.
// Usage: bun check-settings.ts   (needs `bun run build && bunx vite preview --port 4173`)
// Writes shots/settings/*.png and prints GPU ms per tier per scene.
import { chromium, type Page } from 'playwright'
import { mkdirSync } from 'node:fs'
import { captureLogs } from './tools/capture-logs'
import { BROWSER_ARGS, READY_TIMEOUT_MS, VIEWPORT } from './tools/verify-kit'

const url = process.env.URL ?? 'http://localhost:4173/?debug'
const dir = 'shots/settings'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHANNEL ?? 'msedge',
  headless: false,
  args: BROWSER_ARGS,
})

const TIERS = [
  ['baja', 'Baja'],
  ['media', 'Media'],
  ['alta', 'Alta'],
  ['ultra', 'Ultra'],
] as const
const SCENES = [
  ['sol', 'Sol'],
  ['pulsar', 'Púlsar'],
  ['tierra', 'Tierra'],
  ['ftl', 'Salto FTL'],
] as const

// Named probes over the legacy debug object: no eval, only the few values this check reads.
const spike = <T>(page: Page, fn: string) =>
  page.evaluate((expr) => {
    const s = (window as any).__spike
    switch (expr) {
      case 'tier':
        return { tier: s.resolved().tier, initial: s.initialTier(), auto: s.resolved().auto }
      case 'render':
        return s.resolved().render
      case 'auto':
        return s.resolved().auto
      case 'motion':
        return s.resolved().motion
      case 'scene':
        return s.stats().scene
      case 'jumping':
        return s.stats().jumping
      case 'fps':
        return s.stats().fps
      case 'tierResolved':
        return s.resolved().tier
      case 'quality':
        return s.store.get().quality
      case 'stats':
        return s.stats()
      default:
        throw new Error(`unknown spike probe: ${expr}`)
    }
  }, fn) as Promise<T>
const ok = (c: boolean, msg: string) => console.log(`${c ? 'PASS' : 'FAIL'}  ${msg}`)

async function open(page: Page) {
  const ctx = page
  await ctx.getByRole('button', { name: 'Ajustes', exact: true }).click()
  await page.getByRole('dialog', { name: 'Ajustes' }).waitFor()
}
async function closeEsc(page: Page) {
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
}
async function pickTier(page: Page, label: string) {
  await open(page)
  await page.getByRole('radio', { name: label, exact: true }).check()
  await closeEsc(page)
}

async function newPage(dsf: number) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: dsf })
  const page = await ctx.newPage()
  const logs = captureLogs(page)
  await page.goto(url)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.waitForFunction(
    () => (window as any).__spike?.ready === true && (window as any).__spike.stats().earthReady,
    undefined,
    { timeout: READY_TIMEOUT_MS },
  )
  return { ctx, page, logs }
}

// --- 1. functional + a11y checks (DSF 1) ------------------------------------------
{
  const { ctx, page, logs } = await newPage(1)
  const marker = await page.evaluate(() => ((window as any).__marker = Math.random()))
  const info = await spike<any>(page, 'tier')
  console.log('auto start:', JSON.stringify(info))
  ok(info.auto && info.tier === info.initial, 'Automática resolves to the adapter pick')

  await page.waitForTimeout(1500)
  await open(page)
  const dlg = page.getByRole('dialog', { name: 'Ajustes' })
  ok((await dlg.getAttribute('aria-modal')) === 'true', 'dialog has aria-modal')
  ok(
    await page
      .getByRole('button', { name: 'Ajustes', exact: true })
      .evaluate((b) => b.getAttribute('aria-expanded') === 'true'),
    'opener aria-expanded=true',
  )
  ok(
    await page.locator('#hud').evaluate((h: HTMLElement) => h.inert),
    'background HUD is inert while open',
  )
  await page.screenshot({ path: `${dir}/panel-open.png` })

  // focus trap: Tab many times, focus never leaves the dialog
  let leaked = false
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    if (
      !(await page.evaluate(() =>
        document.getElementById('settings')!.contains(document.activeElement),
      ))
    )
      leaked = true
  }
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Shift+Tab')
    if (
      !(await page.evaluate(() =>
        document.getElementById('settings')!.contains(document.activeElement),
      ))
    )
      leaked = true
  }
  ok(!leaked, 'focus trapped (80 Tab / Shift+Tab presses)')

  // every control has an accessible name
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#settings input, #settings button')]
      .filter((e) => {
        const i = e as HTMLInputElement
        const label = i.labels?.length
          ? [...i.labels]
              .map((l) => l.textContent)
              .join('')
              .trim()
          : ''
        return !(label || e.getAttribute('aria-label') || e.textContent?.trim())
      })
      .map((e) => e.outerHTML.slice(0, 80)),
  )
  ok(unnamed.length === 0, `all controls named ${unnamed.length ? JSON.stringify(unnamed) : ''}`)
  const ranges = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLInputElement>('#settings input[type="range"]')].map((r) =>
      r.getAttribute('aria-valuetext'),
    ),
  )
  ok(ranges.every(Boolean), `range inputs have aria-valuetext: ${JSON.stringify(ranges)}`)
  const debugLegend = await page.locator('#debug-group legend').textContent()
  ok(debugLegend === 'Debug', 'debug group present with ?debug')

  await closeEsc(page)
  ok(
    await page.evaluate(() => document.activeElement?.id === 'open-settings'),
    'Esc closes and returns focus to Ajustes',
  )
  ok(await page.locator('#hud').evaluate((h: HTMLElement) => !h.inert), 'HUD no longer inert')

  // live switching without reload
  await pickTier(page, 'Baja')
  await page.waitForTimeout(800)
  let r = await spike<any>(page, 'render')
  ok(
    r.bloomMips === 5 && r.hazeStrength === 0 && r.arcPerLoop === 600,
    `Baja applied live: ${JSON.stringify(r)}`,
  )
  await pickTier(page, 'Ultra')
  await page.waitForTimeout(800)
  r = await spike<any>(page, 'render')
  ok(
    r.bloomMips === 8 && r.hazeStrength === 1 && r.arcPerLoop === 3600,
    `Ultra applied live: ${JSON.stringify(r)}`,
  )
  ok(
    (await page.evaluate(() => (window as any).__marker)) === marker,
    'no page reload while switching tiers',
  )

  // effects
  await open(page)
  const glow = page.getByRole('slider', { name: 'Resplandor' })
  await glow.fill('0')
  ok(
    (await glow.getAttribute('aria-valuetext')) === '0 por ciento',
    'Resplandor 0 -> aria-valuetext',
  )
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${dir}/sol-glow0-ultra.png` })
  await glow.fill('150')
  await page.getByRole('checkbox', { name: 'Distorsión de calor' }).uncheck()
  await page.getByRole('checkbox', { name: 'Partículas' }).uncheck()
  await page.waitForTimeout(500)
  r = await spike<any>(page, 'render')
  ok(
    r.bloomGain === 1.5 && r.hazeStrength === 0 && r.particles === false,
    'effects overrides reach the render config',
  )
  await page.getByRole('button', { name: 'Restablecer' }).click()
  await page.waitForTimeout(300)
  ok(
    (await spike<any>(page, 'auto')) === true && (await glow.inputValue()) === '100',
    'Restablecer restores defaults',
  )
  await closeEsc(page)

  // motion: reduced -> loop stops (frame counter stalls) ; Completo -> runs again
  await open(page)
  await page.getByRole('radio', { name: 'Reducido' }).check()
  await closeEsc(page)
  await page.waitForTimeout(600)
  ok((await spike<any>(page, 'motion')) === 'reduced', 'Movimiento Reducido')
  await page.getByRole('button', { name: 'Saltar', exact: true }).click()
  await page.waitForTimeout(800)
  ok(
    (await spike<any>(page, 'scene')) === 'pulsar',
    'Saltar under reduced motion crossfades to the next scene (no FTL)',
  )
  await open(page)
  await page.getByRole('radio', { name: 'Sistema' }).check()
  await page.getByRole('checkbox', { name: 'Saltar los viajes' }).check()
  await closeEsc(page)
  await page.getByRole('button', { name: 'Sol', exact: true }).click()
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: 'Saltar', exact: true }).click()
  const jumping = await spike<boolean>(page, 'jumping')
  const kind = await page.evaluate(() => (window as any).__spike.stats().scene)
  await page.waitForTimeout(900)
  ok(kind === 'sol' && jumping, 'Saltar los viajes: crossfade timeline (0.5 s), not the 2.5 s FTL')
  ok((await spike<any>(page, 'scene')) === 'pulsar', '...arrives at the target scene within 1 s')

  // scene 3D off -> poster
  await open(page)
  await page.getByRole('radio', { name: 'Desactivada', exact: true }).check()
  await page.waitForTimeout(400)
  const poster = await page.evaluate(() => {
    const p = document.getElementById('poster') as HTMLImageElement
    return { hidden: p.hidden, src: p.getAttribute('src'), alt: p.alt, w: p.naturalWidth }
  })
  ok(
    !poster.hidden && poster.w > 0 && /pulsar/.test(poster.src ?? ''),
    `Escena 3D desactivada shows poster ${JSON.stringify(poster)}`,
  )
  await page.screenshot({ path: `${dir}/panel-scene-off.png` })
  await closeEsc(page)
  const f0 = await spike<number>(page, 'fps')
  await page.getByRole('button', { name: 'Tierra' }).click()
  await page.waitForTimeout(300)
  ok(
    /tierra/.test((await page.getAttribute('#poster', 'src')) ?? ''),
    'scene buttons swap the poster while 3D is off',
  )
  await open(page)
  await page.getByRole('radio', { name: 'Activada', exact: true }).check()
  await closeEsc(page)
  await page.waitForTimeout(1500)
  ok(
    await page.evaluate(() => (document.getElementById('poster') as HTMLImageElement).hidden),
    '3D back on hides the poster',
  )
  void f0

  // persistence across reload
  await pickTier(page, 'Media')
  await page.reload()
  await page.waitForFunction(() => (window as any).__spike?.ready === true)
  ok(
    (await spike<any>(page, 'tierResolved')) === 'media' &&
      (await spike<any>(page, 'quality')) === 'media',
    'choice persisted across reload',
  )

  console.log('browser logs:', logs.length ? [...new Set(logs)].slice(0, 8) : 'none')
  await ctx.close()
}

// --- 2. measurements ----------------------------------------------------------------
type MeasureTable = Record<string, Record<string, string>>

async function captureShot(page: Page, dsf: number, tid: string, sid: string) {
  if (dsf !== 1 || (tid !== 'baja' && tid !== 'ultra')) return
  if (sid === 'sol') await page.screenshot({ path: `${dir}/sol-${tid}-1280x720.png` })
  if (sid === 'tierra') await page.screenshot({ path: `${dir}/tierra-${tid}-1280x720.png` })
}

async function measureScene(
  page: Page,
  dsf: number,
  tid: string,
  sid: string,
  slabel: string,
  table: MeasureTable,
) {
  await page.getByRole('button', { name: slabel, exact: true }).click()
  await page.waitForTimeout(900)
  if (sid === 'sol') await page.evaluate(() => (window as any).__spike.setTime(8.4))
  if (sid === 'ftl') await page.evaluate(() => (window as any).__spike.setVelocity(0.85))
  // wait for the GPU timing window to refill after the change
  await page.waitForTimeout(3500)
  const s = await spike<any>(page, 'stats')
  table[tid]![sid] = `${s.gpuMs.toFixed(2)}`
  await captureShot(page, dsf, tid, sid)
  if (dsf === 2 && sid === 'sol') table[tid]!.canvas = s.size.join('x')
  if (sid === 'ftl') await page.evaluate(() => (window as any).__spike.setVelocity(0))
}

async function measureTier(
  page: Page,
  dsf: number,
  tid: string,
  tlabel: string,
  table: MeasureTable,
) {
  await pickTier(page, tlabel)
  table[tid] = {}
  for (const [sid, slabel] of SCENES) await measureScene(page, dsf, tid, sid, slabel, table)
}

function printTable(dsf: number, table: MeasureTable) {
  console.log(`\nGPU ms (timestamp-query), 1280x720 viewport, deviceScaleFactor ${dsf}`)
  console.log(
    'tier    ' + [...SCENES.map((s) => s[0].padEnd(8)), dsf === 2 ? 'canvas' : ''].join(' '),
  )
  for (const [tid] of TIERS)
    console.log(
      tid.padEnd(8) +
        [...SCENES.map(([sid]) => table[tid]![sid]!.padEnd(8)), table[tid]!.canvas ?? ''].join(' '),
    )
}

async function measure(dsf: number) {
  const { ctx, page, logs } = await newPage(dsf)
  const table: MeasureTable = {}
  for (const [tid, tlabel] of TIERS) await measureTier(page, dsf, tid, tlabel, table)
  printTable(dsf, table)
  console.log('browser logs:', logs.length ? [...new Set(logs)].slice(0, 6) : 'none')
  await ctx.close()
}
await measure(1)
await measure(2)
await browser.close()
