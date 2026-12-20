// Shared Playwright bootstrap for the scene verification scripts.
import { chromium, type Browser } from 'playwright'

export const VIEWPORT = { width: 1280, height: 720 }
export const READY_TIMEOUT_MS = 60_000
export const BROWSER_ARGS = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--ignore-gpu-blocklist',
  '--enable-webgpu-developer-features',
]

export function launchBrowser() {
  return chromium.launch({ channel: 'msedge', headless: false, args: BROWSER_ARGS })
}

export function makePreset(opts: { haze?: boolean | null; pulsar?: Record<string, unknown> } = {}) {
  const haze = opts.haze === undefined ? null : opts.haze
  return {
    v: 1,
    quality: 'alta',
    effects: { glow: null, haze, particles: null },
    motion: { mode: 'system', skipTravel: false },
    pulsar: {
      tempK: 54000,
      axisTiltX: 20,
      axisTiltY: 18,
      spinPeriod: 1.25,
      disk: true,
      diskIntensity: 40,
      ...(opts.pulsar ?? {}),
    },
    sound: { enabled: false, volume: 60 },
    scene3d: true,
  }
}

interface OpenOptions {
  preset: ReturnType<typeof makePreset>
  viewport?: { width: number; height: number }
  dsf?: number
  hideHud?: boolean
  logs?: string[]
}

export async function openScenePage(browser: Browser, o: OpenOptions) {
  const url = process.env.URL ?? 'http://localhost:4173/'
  const ctx = await browser.newContext({
    viewport: o.viewport ?? VIEWPORT,
    deviceScaleFactor: o.dsf ?? 1,
  })
  await ctx.addInitScript(
    (p) => localStorage.setItem('sun-ftl:settings:v1', JSON.stringify(p)),
    o.preset,
  )
  const page = await ctx.newPage()
  const logs = o.logs ?? []
  page.on('console', (m) => m.type() === 'error' && logs.push(m.text()))
  page.on('pageerror', (e) => logs.push(e.message))
  await page.goto(url)
  await page.waitForFunction(
    () => (window as any).__spike?.ready === true && (window as any).__spike.stats().earthReady,
    undefined,
    { timeout: READY_TIMEOUT_MS },
  )
  if (o.hideHud) await page.addStyleTag({ content: '#hud{display:none !important}' })
  return { ctx, page, logs }
}

export async function sequence<T>(
  items: readonly T[],
  fn: (item: T, i: number) => Promise<unknown>,
) {
  await items.reduce<Promise<unknown>>(
    (chain, item, i) => chain.then(() => fn(item, i)),
    Promise.resolve(),
  )
}
