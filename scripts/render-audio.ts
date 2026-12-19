// Offline audio renders with OfflineAudioContext (real Web Audio graph) in headless Chromium.
// Usage: bun scripts/render-audio.ts   -> WAVs in E:\Proyectos\_scratch\audio-renders\
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { chromium } from '../scene/node_modules/playwright/index.mjs'

const repo = join(import.meta.dir, '..')
const outDir = 'E:/Proyectos/_scratch/audio-renders'
const buildDir = join(outDir, '_build')
mkdirSync(outDir, { recursive: true })
mkdirSync(buildDir, { recursive: true })

/** Use a locally installed Chromium when Playwright's pinned build is not downloaded. */
function localChromium(): string | undefined {
  const base =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    (process.platform === 'win32'
      ? join(homedir(), 'AppData', 'Local', 'ms-playwright')
      : join(homedir(), '.cache', 'ms-playwright'))
  if (!existsSync(base)) return undefined
  for (const dir of readdirSync(base)
    .filter((d) => d.startsWith('chromium'))
    .sort()
    .reverse()) {
    const candidates = [
      join(base, dir, 'chrome-win64', 'chrome.exe'),
      join(base, dir, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
      join(base, dir, 'chrome-linux', 'chrome'),
      join(base, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
    ]
    for (const c of candidates) if (existsSync(c)) return c
  }
  return undefined
}

const toImport = (p: string) => {
  const rel = relative(buildDir, p).replaceAll('\\', '/')
  return rel.startsWith('.') ? rel : './' + rel
}
const synthPath = toImport(join(repo, 'src/space/audio/synth.ts'))
const gatePath = toImport(join(repo, 'src/space/audio/gate.ts'))

const entry = `
import {
  createMasterChain, startHum, scheduleSpool, startCruise, scheduleRelease, scheduleTick,
  createRadioVoice, RADIO_BUS_LEVEL,
} from '${synthPath}'
import { volumeToGain } from '${gatePath}'

const SR = 48000
const PRE = 0.25

function wavBase64(samples) {
  const n = samples.length
  const bytes = new Uint8Array(44 + n * 2)
  const dv = new DataView(bytes.buffer)
  const str = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE')
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true)
  dv.setUint32(24, SR, true); dv.setUint32(28, SR * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true)
  str(36, 'data'); dv.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    dv.setInt16(44 + i * 2, Math.round(s * 32767), true)
  }
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  }
  return btoa(bin)
}

window.__audioRender = async (spec) => {
  const pre = spec.preRoll ? PRE : 0
  const seconds = pre + spec.seconds
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.round(seconds * SR)), SR)
  const chain = createMasterChain(ctx)
  chain.master.gain.value = spec.gain === undefined ? 1 : spec.gain
  if (spec.kind === 'hum') {
    startHum(ctx, chain.input, pre)
  } else if (spec.kind === 'spool') {
    scheduleSpool(ctx, chain.input, spec.durationMs || 4000, pre)
  } else if (spec.kind === 'cruise') {
    startCruise(ctx, chain.input, pre)
  } else if (spec.kind === 'release') {
    scheduleRelease(ctx, chain.input, pre)
  } else if (spec.kind === 'tick') {
    scheduleTick(ctx, chain.input, spec.variant || 'route', pre)
  } else if (spec.kind === 'radio' || spec.kind === 'mix') {
    const radioBus = ctx.createGain()
    radioBus.gain.value = RADIO_BUS_LEVEL
    radioBus.connect(chain.input)
    if (spec.kind === 'mix') startHum(ctx, chain.input, pre)
    const bin = atob(spec.audioBase64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const decoded = await ctx.decodeAudioData(bytes.buffer)
    const voice = createRadioVoice(ctx, radioBus, decoded, spec.seed || 7)
    voice.gain.gain.value = 1
    voice.start(pre)
  }
  const rendered = await ctx.startRendering()
  const data = rendered.getChannelData(0)
  const out = pre > 0 ? data.slice(Math.round(pre * SR)) : data
  return wavBase64(out)
}
window.__volumeGain = volumeToGain
`
const entryPath = join(buildDir, '_entry.ts')
await Bun.write(entryPath, entry)

const result = await Bun.build({
  entrypoints: [entryPath],
  target: 'browser',
  format: 'iife',
  outdir: buildDir,
  naming: '_entry.js',
})
if (!result.success) {
  console.error(result.logs)
  process.exit(1)
}

const executablePath = localChromium()
const browser = await chromium.launch(executablePath ? { executablePath } : {})
const page = await browser.newPage()
await page.setContent('<!doctype html><html><body></body></html>')
await page.addScriptTag({ path: join(buildDir, '_entry.js') })

async function render(name: string, spec: Record<string, unknown>) {
  const b64 = (await page.evaluate(
    (s) =>
      (window as unknown as { __audioRender: (spec: unknown) => Promise<string> }).__audioRender(s),
    spec,
  )) as string
  const path = join(outDir, name)
  await Bun.write(path, Buffer.from(b64, 'base64'))
  console.log('rendered', path)
}

const bodies = [
  'sol',
  'tierra',
  'luna',
  'marte',
  'jupiter',
  'saturno',
  'neptuno',
  'salto',
  'pulsar',
]
const seeds: Record<string, number> = {
  sol: 17,
  tierra: 18,
  luna: 19,
  marte: 20,
  jupiter: 21,
  saturno: 22,
  neptuno: 23,
  salto: 24,
  pulsar: 25,
}

await render('hum-10s.wav', { kind: 'hum', seconds: 10, preRoll: false })
await render('spool.wav', { kind: 'spool', seconds: 4, durationMs: 4000, preRoll: true })
await render('cruise-5s.wav', { kind: 'cruise', seconds: 5, preRoll: true })
await render('release.wav', { kind: 'release', seconds: 1.6, preRoll: true })
await render('tick.wav', { kind: 'tick', seconds: 0.15, variant: 'route', preRoll: true })

let saturnB64 = ''
for (const body of bodies) {
  const bytes = await Bun.file(join(repo, 'public/audio', `${body}.ogg`)).arrayBuffer()
  const b64 = Buffer.from(bytes).toString('base64')
  if (body === 'saturno') saturnB64 = b64
  await render(`radio-${body}.wav`, {
    kind: 'radio',
    seconds: 20,
    audioBase64: b64,
    seed: seeds[body],
    preRoll: true,
  })
}

// Extra checks: the full bed at 100 % volume (unity) and at the default 60 %.
await render('mix-100.wav', {
  kind: 'mix',
  seconds: 20,
  audioBase64: saturnB64,
  seed: seeds.saturno,
  gain: 1,
  preRoll: true,
})
const defaultGain = (await page.evaluate(() =>
  (window as unknown as { __volumeGain: (v: number) => number }).__volumeGain(60),
)) as number
await render('mix-default-60.wav', {
  kind: 'mix',
  seconds: 20,
  audioBase64: saturnB64,
  seed: seeds.saturno,
  gain: defaultGain,
  preRoll: true,
})

await browser.close()
