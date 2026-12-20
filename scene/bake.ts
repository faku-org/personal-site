// Offline poster bake: same WGSL + same renderer.ts as the browser, run on
// Dawn through vgpu/node. Usage: bun bake.ts [width height]
// Writes posters/<scene>.webp (q90) and posters/<scene>.png (deflate 9, palette-free).
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { resolveShader } from '@vgpu/wgsl/runtime'
import { prepareShader } from '@vgpu/wgsl/prepare'
import * as vgpu from 'vgpu/node'
import {
  createRenderer,
  packEarth,
  packGrey,
  PLANET_FILES,
  type PlanetTexKey,
  type PlanetImages,
  REQUIRED_LIMITS,
  type Shaders,
  type RenderState,
} from './src/renderer'
import { renderConfigFor } from './src/settings/apply'

const W = Number(process.argv[2] ?? 1920)
const H = Number(process.argv[3] ?? 1080)
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

async function load(name: string) {
  const entry = here(`./src/shaders/${name}.wgsl`)
  const resolved = await resolveShader({ entry })
  return prepareShader(resolved, entry)
}

async function decodePixels(file: string) {
  const { data, info } = await sharp(here(file))
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return {
    w: info.width,
    h: info.height,
    data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
  }
}

const t0 = performance.now()
const names = {
  sun: 'sun',
  sunSim: 'sunsim',
  sunParticles: 'sunparticles',
  sunLoops: 'sunloops',
  pulsar: 'pulsar',
  pulsarLines: 'pulsarlines',
  earth: 'earth',
  planets: 'planets',
  ftlSim: 'ftlsim',
  ftlStars: 'ftlstars',
  ftlBg: 'ftlbg',
  map: 'map',
  orbits: 'orbits',
  ftlBlur: 'ftlblur',
  haze: 'haze',
  bloomDown: 'bloomdown',
  bloomUp: 'bloomup',
  blend: 'blend',
  composite: 'composite',
  fxaa: 'fxaa',
} as const
const shaders = {} as Shaders
const prepared = await Promise.all(
  Object.entries(names).map(async ([k, n]) => [k, await load(n)] as const),
)
for (const [k, s] of prepared) (shaders as any)[k] = s
console.log(`shaders resolved+prepared: ${(performance.now() - t0).toFixed(0)} ms`)

const tInit = performance.now()
let gpu: vgpu.Gpu
let canTime = true
try {
  gpu = await vgpu.init({
    requiredLimits: REQUIRED_LIMITS,
    requiredFeatures: ['timestamp-query'],
  } as any)
} catch {
  canTime = false
  gpu = await vgpu.init({ requiredLimits: REQUIRED_LIMITS } as any)
}
console.log(`init: ${(performance.now() - tInit).toFixed(0)} ms, timestamp-query: ${canTime}`)
const timer = canTime ? vgpu.timer(gpu) : undefined
let lastGpu = -1
timer?.onResults((s) => (lastGpu = Object.values(s).reduce((a, b) => a + b, 0)))

const out = vgpu.target(gpu, { size: [W, H], format: 'rgba8unorm' })
const tR = performance.now()
const r = createRenderer(vgpu as any, gpu, shaders, {
  size: [W, H],
  timer,
  tonemap: process.env.TM ? Number(process.env.TM) : undefined,
  config: renderConfigFor('alta'),
})
await r.prewarm(out)
console.log(`renderer+pipelines compiled: ${(performance.now() - tR).toFixed(0)} ms`)

const tTex = performance.now()
const [day, night, ocean] = await Promise.all([
  decodePixels('./assets/earth/day.jpg'),
  decodePixels('./assets/earth/night.jpg'),
  decodePixels('./assets/earth/ocean.png'),
])
r.setEarthImages(packEarth(day.data, night.data, day.w, day.h, ocean.data, ocean.w, ocean.h))
const clouds = await decodePixels('./assets/planets/tierra_clouds.jpg')
r.setEarthClouds(packGrey(clouds.data, clouds.w, clouds.h))
const missing: string[] = []
for (const k of Object.keys(PLANET_FILES) as PlanetTexKey[]) {
  try {
    const im = await decodePixels(`./assets/planets/${PLANET_FILES[k]}`)
    r.setPlanetImages({ [k]: { width: im.w, height: im.h, rgba: im.data } } as PlanetImages)
  } catch {
    missing.push(PLANET_FILES[k])
  }
}
if (missing.length) console.log('planet textures MISSING:', missing.join(', '))
console.log(
  `earth textures decoded+mipmapped+uploaded: ${(performance.now() - tTex).toFixed(0)} ms`,
)

const base: RenderState = {
  time: 0,
  dt: 0,
  a: 'sol',
  mix: 0,
  flash: 0,
  velocity: 0,
  fovDeg: 70,
  scroll: 0,
}
// Saturno at 32 s with tilt -0.45: camera 27 deg above the ring plane, Sun 10 deg above it (ring shadow lands on the planet), phase ~68 deg.
// Planet posters: camera/sun phase angle ~63 deg at t = 30 s (terminator visible, mostly lit).
const PLANET_T = 30
const only = process.env.ONLY?.split(',')
const jobs0: { file: string; state: RenderState }[] = [
  { file: 'sol', state: { ...base, a: 'sol', time: Number(process.env.SOL_T ?? 9.0) } },
  { file: 'pulsar', state: { ...base, a: 'pulsar', time: Number(process.env.PUL_T ?? 0.31) } },
  { file: 'tierra', state: { ...base, a: 'tierra', time: Number(process.env.EARTH_T ?? 4.0) } },
  {
    file: 'luna',
    state: {
      ...base,
      a: 'luna',
      time: Number(process.env.LUNA_T ?? PLANET_T),
      camTime: process.env.CAM_T ? Number(process.env.CAM_T) : undefined,
    },
  },
  {
    file: 'marte',
    state: {
      ...base,
      a: 'marte',
      time: Number(process.env.MARTE_T ?? PLANET_T),
      camTime: process.env.CAM_T ? Number(process.env.CAM_T) : undefined,
    },
  },
  {
    file: 'jupiter',
    state: {
      ...base,
      a: 'jupiter',
      time: Number(process.env.JUPITER_T ?? PLANET_T),
      camTime: process.env.CAM_T ? Number(process.env.CAM_T) : undefined,
    },
  },
  {
    file: 'saturno',
    state: {
      ...base,
      a: 'saturno',
      time: Number(process.env.SATURNO_T ?? 32),
      camTime: process.env.CAM_T ? Number(process.env.CAM_T) : undefined,
    },
  },
  {
    file: 'neptuno',
    state: {
      ...base,
      a: 'neptuno',
      time: Number(process.env.NEPTUNO_T ?? PLANET_T),
      camTime: process.env.CAM_T ? Number(process.env.CAM_T) : undefined,
    },
  },
  { file: 'ftl', state: { ...base, a: 'ftl', time: 2, velocity: 0.85, fovDeg: 88, scroll: 3.1 } },
  // FTL exit into the pulsar: crossfade + the HDR exit bloom.
  {
    file: 'exit',
    state: {
      ...base,
      a: 'ftl',
      b: 'pulsar',
      mix: 0.55,
      flash: 1,
      time: 2.3,
      velocity: 0.2,
      fovDeg: 76,
      scroll: 3.4,
    },
  },
]
const onlySet = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : undefined
const jobs = onlySet ? jobs0.filter((j) => onlySet.has(j.file)) : jobs0
const tag = process.env.TAG ?? ''

interface BakeJob {
  file: string
  state: RenderState
}

async function writePoster(file: string, px: Uint8Array) {
  const img = sharp(Buffer.from(px.buffer, px.byteOffset, px.byteLength), {
    raw: { width: W, height: H, channels: 4 },
  }).removeAlpha()
  const tE = performance.now()
  const [webp, png] = await Promise.all([
    img.clone().webp({ quality: 90, effort: 5 }).toBuffer(),
    img.clone().png({ compressionLevel: 9, adaptiveFiltering: true, effort: 10 }).toBuffer(),
  ])
  writeFileSync(here(`./posters/${file}${tag}.webp`), webp)
  writeFileSync(here(`./posters/${file}${tag}.png`), png)
  console.log(
    `  wrote ${file}.webp ${(webp.length / 1024).toFixed(0)} KB, ${file}.png ${(png.length / 1024).toFixed(0)} KB (encode ${(performance.now() - tE).toFixed(0)} ms)`,
  )
}

async function renderPass(job: BakeJob, pass: 'cold' | 'warm') {
  const t = performance.now()
  const f = vgpu.frame(gpu, (fr) => r.render(fr, out, job.state))
  await f.done
  const px = await out.color.read({ mipLevel: 0, region: 'all' })
  const ms = performance.now() - t
  await gpu.settled()
  console.log(
    `${job.file} ${pass}: ${ms.toFixed(0)} ms (render+readback)${lastGpu >= 0 ? `, GPU ${lastGpu.toFixed(2)} ms` : ''}`,
  )
  if (pass === 'warm') await writePoster(job.file, px)
}

// Render twice: first call includes lazy resource creation, second is steady state.
async function bakeJob(job: BakeJob) {
  await renderPass(job, 'cold')
  await renderPass(job, 'warm')
}

mkdirSync(here('./posters/'), { recursive: true })
await jobs.reduce((chain, job) => chain.then(() => bakeJob(job)), Promise.resolve())
gpu.dispose()
