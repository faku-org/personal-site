// Scene renderer shared by the browser (vgpu) and the Node bake (vgpu/node).
// It only receives the vgpu API surface + prepared shaders, so both runtimes
// execute exactly the same WGSL.
//
// Pipeline per frame:
//   scene(s) -> rgba16float HDR (alpha is legacy, ignored). Background lensing/refraction is per ray in the scene shaders.
//   [crossfade]  -> haze (FTL exit burst + reserved warp-bubble slot; no atmospheric/gravity resampling)
//   -> bloom: N-level (RenderConfig.bloomMips) 13-tap downsample (Karis on the first) + tent upsample
//   -> composite: bloom mix, lens glare/starburst, exposure, AgX, dither.

import type * as V from 'vgpu'
import type { ShaderSource } from 'vgpu'
import { ALTA_CONFIG } from './settings/apply'
import { mipChain, packEarth, packGrey, type MipLevel } from './texpack'
import {
  BASE_ARC_PER_LOOP,
  BASE_CME,
  BASE_FTL,
  MAX_BLOOM_MIPS,
  MAX_PARTICLE_SCALE,
  type RenderConfig,
} from './settings/schema'
import {
  PLANET_BODY,
  PLANET_DIST,
  PULSAR,
  SUN,
  orbitCamera,
  sceneBaseFov,
  type OrbitPose,
  type ViewProjection,
} from './camera'

export type Api = Pick<
  typeof V,
  'effect' | 'draw' | 'compute' | 'storage' | 'target' | 'sampler' | 'texture'
>
type Gpu = V.Gpu
type Target = V.Target
type Frame = V.Frame
type Timer = V.Timer

export type SceneId =
  | 'sol'
  | 'pulsar'
  | 'tierra'
  | 'luna'
  | 'marte'
  | 'jupiter'
  | 'saturno'
  | 'neptuno'
  | 'ftl'
  | 'map'
export const SCENES: SceneId[] = [
  'sol',
  'pulsar',
  'tierra',
  'luna',
  'marte',
  'jupiter',
  'saturno',
  'neptuno',
  'ftl',
]

export interface Shaders {
  sun: ShaderSource
  sunSim: ShaderSource
  sunParticles: ShaderSource
  sunLoops: ShaderSource
  pulsar: ShaderSource
  pulsarLines: ShaderSource
  earth: ShaderSource
  planets: ShaderSource
  ftlSim: ShaderSource
  ftlStars: ShaderSource
  ftlBg: ShaderSource
  map: ShaderSource
  ftlBlur: ShaderSource
  haze: ShaderSource
  bloomDown: ShaderSource
  bloomUp: ShaderSource
  blend: ShaderSource
  composite: ShaderSource
  fxaa: ShaderSource
}

export interface RenderState {
  time: number // seconds since start; frozen for still frames
  dt: number // seconds; 0 for still frames
  a: SceneId
  b?: SceneId // second scene while crossfading
  mix: number // 0 = a, 1 = b
  flash: number // exit flash 0..1
  velocity: number // FTL velocity 0..1
  fovDeg: number // FTL field of view
  scroll: number // FTL tunnel scroll (integrated on the CPU)
  sunset?: boolean // test hook: camera with the Sun right behind the limb (planets with air, Earth)
  sunsetOffDeg?: number // override: how far inside the geometric limb the Sun centre sits, deg
  camTime?: number // planet scenes: time used for camera + body spin (flow still runs on `time`); test/bake hook
  adaptEV?: number // eye-adaptation offset in stops (0 = adapted)
  starK?: number // pulsar surface temperature override (test hook), K
  pulsar?: PulsarState
  /** Per-scene orbit camera override (from the controller). Missing scenes use their default camera. */
  orbit?: Partial<Record<SceneId, OrbitPose>>
  /** Off-axis principal point + framing zoom-out for the view inset. */
  view?: ViewProjection
  /** System map: packed layout buffer (scene/src/map.ts) and selected stop index. */
  map?: { data: Float32Array<ArrayBuffer>; selected: number; highlight: number; moon: number }
}

export interface PulsarState {
  tempK: number
  axisTiltX: number // degrees about camera X
  axisTiltY: number // degrees about world Y
  spinPeriod: number // seconds per rotation
  disk: boolean
  diskIntensity: number // 0..100
}

export const PULSAR_DEFAULT_STATE: PulsarState = {
  tempK: 54000,
  axisTiltX: 20,
  axisTiltY: 18,
  spinPeriod: 1.25,
  disk: true,
  diskIntensity: 40,
}

export const PULSAR_K = 54000

// Same blackbody fit as common.wgsl (Helland, sRGB -> linear, max channel 1),
// white-balanced to 6500 K. Used to tint the lens veil like the star.
export function blackbodyRGB(kelvin: number): [number, number, number] {
  const f = (k: number): [number, number, number] => {
    const t = Math.min(Math.max(k, 1000), 40000) / 100
    let r = 1,
      g: number,
      b = 1
    if (t <= 66) {
      g = 0.39008157 * Math.log(t) - 0.63184144
      b = t <= 19 ? 0 : 0.54320679 * Math.log(t - 10) - 1.19625409
    } else {
      r = 1.29293619 * Math.pow(t - 60, -0.1332047592)
      g = 1.12989086 * Math.pow(t - 60, -0.0755148492)
    }
    const lin = (c: number) => {
      c = Math.min(Math.max(c, 0), 1)
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    return [lin(r), lin(g), lin(b)]
  }
  const c = f(kelvin)
  const w = f(6500)
  const v = c.map((x, i) => x / Math.max(w[i]!, 1e-3))
  const m = Math.max(...v)
  return [v[0]! / m, v[1]! / m, v[2]! / m]
}

// `mips`: a precomputed mip chain (level 0 = the image), e.g. from the decode worker; without it the
// chain is built on the CPU at upload.
export interface SkyImage {
  width: number
  height: number
  rgba: Uint8Array
  mips?: MipLevel[]
}

export interface EarthImages {
  day: { width: number; height: number; rgba: Uint8Array; mips?: MipLevel[] } // day RGB + night lights in A
  ocean: { width: number; height: number; r: Uint8Array; mips?: MipLevel[] }
}

// Planet map slots (binding names in planets.wgsl). Colour maps are sRGB.
export type PlanetTexKey =
  | 'lunaTex'
  | 'lunaHeight'
  | 'marsTex'
  | 'marsHeight'
  | 'jupiterTex'
  | 'saturnTex'
  | 'ringTex'
  | 'neptuneTex'
  | 'ioTex'
  | 'europaTex'
  | 'ganymedeTex'
  | 'callistoTex'
export type PlanetImages = Partial<
  Record<PlanetTexKey, { width: number; height: number; rgba: Uint8Array; mips?: MipLevel[] }>
>
// Texture slots map.wgsl binds (subset of PLANET_TEX keys).
const MAP_TEX_KEYS = new Set<PlanetTexKey>([
  'lunaTex',
  'marsTex',
  'jupiterTex',
  'saturnTex',
  'ringTex',
  'neptuneTex',
])

export const PLANET_FILES: Record<PlanetTexKey, string> = {
  lunaTex: 'luna_albedo.jpg',
  lunaHeight: 'luna_height.png',
  marsTex: 'marte_albedo.jpg',
  marsHeight: 'marte_height.png',
  jupiterTex: 'jupiter_albedo.jpg',
  saturnTex: 'saturno_albedo.jpg',
  ringTex: 'saturno_rings.png',
  neptuneTex: 'neptuno_albedo.jpg',
  ioTex: 'io_albedo.jpg',
  europaTex: 'europa_albedo.jpg',
  ganymedeTex: 'ganymedes_albedo.jpg',
  callistoTex: 'calisto_albedo.jpg',
}

export const REQUIRED_LIMITS = { maxStorageBuffersInVertexStage: 1 } as const

const HDR = 'rgba16float' as const
const CLEAR = [0, 0, 0, 0] as const
// Einstein angle (rad) of the per-ray point-mass lens in pulsar.wgsl/pulsarlines.wgsl;
// scaled by sqrt(cfg.hazeStrength) so 0 = no lensing (theta_E^2 is what deflects).
const PULSAR_THETA_E = 0.06

// Per-scene look: exposure (linear), bloom mix (energy-conserving), lens.
interface Look {
  tonemap: number // 0 = AgX, 1 = ACES fitted
  exposure: number
  bloom: number
  saturation: number
  veil: number
  burst: number
  spike: number
  tint: [number, number, number]
  veilR: number // veiling-glare radius (uv units)
}
export const LOOK: Record<SceneId, Look> = {
  sol: {
    tonemap: 1,
    exposure: 0.16,
    bloom: 0.12,
    saturation: 1.25,
    veil: 0.4,
    burst: 0.25,
    spike: 0.07,
    tint: [1.0, 0.72, 0.4],
    veilR: 0.3,
  },
  pulsar: {
    tonemap: 0,
    exposure: 0.6,
    bloom: 0.14,
    saturation: 1.3,
    veil: 0.6,
    burst: 0.2,
    spike: 0.08,
    tint: [0.75, 0.85, 1.0],
    veilR: 0.16,
  },
  tierra: {
    tonemap: 0,
    exposure: 1.25,
    bloom: 0.05,
    saturation: 1.12,
    veil: 0.0,
    burst: 0.0,
    spike: 0.2,
    tint: [1.0, 0.9, 0.75],
    veilR: 0.9,
  },
  luna: {
    tonemap: 0,
    exposure: 0.85,
    bloom: 0.04,
    saturation: 1.25,
    veil: 0,
    burst: 0,
    spike: 0.1,
    tint: [0.85, 0.88, 1.0],
    veilR: 0.25,
  },
  marte: {
    tonemap: 0,
    exposure: 0.85,
    bloom: 0.04,
    saturation: 1.25,
    veil: 0,
    burst: 0,
    spike: 0.1,
    tint: [1.0, 0.8, 0.65],
    veilR: 0.28,
  },
  jupiter: {
    tonemap: 0,
    exposure: 0.85,
    bloom: 0.04,
    saturation: 1.25,
    veil: 0,
    burst: 0,
    spike: 0.12,
    tint: [1.0, 0.85, 0.65],
    veilR: 0.3,
  },
  saturno: {
    tonemap: 0,
    exposure: 0.85,
    bloom: 0.04,
    saturation: 1.25,
    veil: 0,
    burst: 0,
    spike: 0.12,
    tint: [1.0, 0.88, 0.7],
    veilR: 0.32,
  },
  neptuno: {
    tonemap: 0,
    exposure: 0.85,
    bloom: 0.04,
    saturation: 1.25,
    veil: 0,
    burst: 0,
    spike: 0.12,
    tint: [0.7, 0.85, 1.0],
    veilR: 0.28,
  },
  ftl: {
    tonemap: 1,
    exposure: 0.95,
    bloom: 0.05,
    saturation: 1.15,
    veil: 0,
    burst: 0,
    spike: 0.2,
    tint: [1, 1, 1],
    veilR: 0.04,
  },
  map: {
    tonemap: 0,
    exposure: 1.0,
    bloom: 0.08,
    saturation: 1.12,
    veil: 0,
    burst: 0,
    spike: 0,
    tint: [1, 1, 1],
    veilR: 0.04,
  },
}

// Sun particle budget. Buffers are allocated once for the largest tier; the
// active counts come from RenderConfig and can change every frame.
const LOOPS = 46
const SPIN_RATE = 0.012
const FLARE_LOOPS = 4 // the last loops are moved to each eruption site
const MAX_PER_LOOP = Math.ceil(BASE_ARC_PER_LOOP * MAX_PARTICLE_SCALE)
const MAX_SUN_PARTICLES = LOOPS * MAX_PER_LOOP + Math.ceil(BASE_CME * MAX_PARTICLE_SCALE)
// FTL edge coordinate (1 = middle of a frame edge, ~1.19 = corner) where the warp
// bubble wall starts to bend and blur the image: the outer ~20 % of the frame.
const FTL_EDGE_START = 0.8
// Tap spacing (texels) of the edge blur: sigma ~3 px x stride.
const FTL_BLUR_STRIDE = 1.7
const FTL_STARS = Math.ceil(BASE_FTL * MAX_PARTICLE_SCALE) // allocation size
const CME_DUR = 11

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type V3 = [number, number, number]
const norm = (v: number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1
  return [v[0]! / l, v[1]! / l, v[2]! / l]
}
const cross = (a: number[], b: number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
]
const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!

function loopAt(A: V3, rnd: () => number, theta: number, tilt?: V3) {
  const t = norm(cross(A, tilt ?? norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5])))
  const B = norm([
    A[0] * Math.cos(theta) + t[0] * Math.sin(theta),
    A[1] * Math.cos(theta) + t[1] * Math.sin(theta),
    A[2] * Math.cos(theta) + t[2] * Math.sin(theta),
  ])
  return B
}

// --- Sunspots: 32 seeded groups over the whole sphere (main spots + satellites).
// Stride 8 floats: posRad xyzw, meta = umbra ratio, period (s), phase, seed.
const SPOT_N = 32
function makeSpots() {
  const rnd = mulberry32(2024)
  const out = new Float32Array(SPOT_N * 8)
  const dirs: V3[] = []
  let idx = 0
  const push = (dir: V3, rad: number) => {
    const o = idx * 8
    out.set([dir[0], dir[1], dir[2], rad], o)
    out.set([0.34 + rnd() * 0.18, 150 + rnd() * 200, rnd(), rnd()], o + 4)
    dirs.push(dir)
    idx++
  }
  for (let g = 0; g < 12 && idx < SPOT_N; g++) {
    // Active-latitude weighted directions, all longitudes.
    const y = (rnd() * 2 - 1) * (rnd() < 0.85 ? 0.8 : 0.97)
    const phi = rnd() * Math.PI * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const main = norm([r * Math.cos(phi), y, r * Math.sin(phi)])
    const rad = 0.028 + rnd() * 0.03
    push(main, rad)
    const sats = idx < SPOT_N ? (rnd() < 0.7 ? 2 : 1) : 0
    for (let k = 0; k < sats && idx < SPOT_N; k++) {
      const t1 = norm(cross(main, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]))
      const t2 = cross(main, t1)
      const a = rnd() * Math.PI * 2
      const off = rad * (1.3 + rnd() * 1.3)
      const dir = norm([
        main[0] + (t1[0] * Math.cos(a) + t2[0] * Math.sin(a)) * off,
        main[1] + (t1[1] * Math.cos(a) + t2[1] * Math.sin(a)) * off,
        main[2] + (t1[2] * Math.cos(a) + t2[2] * Math.sin(a)) * off,
      ])
      push(dir, rad * (0.35 + rnd() * 0.3))
    }
  }
  while (idx < SPOT_N) push(norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), 0.016 + rnd() * 0.016)
  return { data: out, dirs }
}
const SPOT_LIST = makeSpots()

// --- Magnetic loop pool with per-cycle regeneration -------------------------
// The loop buffer is regenerated deterministically per (slot, cycle): the
// spec for a cycle containing time t is a pure function of (slot, cycle), so
// setTime jumps and poster bakes stay reproducible. Each cycle lasts
// 30-56 s: birth growth, mature sway/strands, death sink+fade, then recycle
// with a fresh random location/tint/size.
const SLOT_PERIOD = new Float32Array(LOOPS)
const SLOT_ANCHOR = new Float32Array(LOOPS)
{
  const rnd = mulberry32(41)
  for (let i = 0; i < LOOPS; i++) {
    SLOT_PERIOD[i] = 30 + rnd() * 26
    SLOT_ANCHOR[i] = -rnd() * 56
  }
}
const slotCycle = new Int32Array(LOOPS).fill(1 << 30)

function rotYSun(v: V3, ang: number): V3 {
  const c = Math.cos(ang),
    sn = Math.sin(ang)
  return [c * v[0] + sn * v[2], v[1], -sn * v[0] + c * v[2]]
}
// World (camera-facing) direction -> sun frame at the given scene time.
const worldToSun = (w: V3, time: number): V3 => rotYSun(w, -time * SPIN_RATE)
const sunToWorld = (v: V3, time: number): V3 => rotYSun(v, time * SPIN_RATE)

function loopSpec(slot: number, cycle: number, cycleStart: number, out: Float32Array) {
  const rnd = mulberry32((Math.imul(slot + 1, 0x9e3779b1) ^ Math.imul(cycle + 7, 0x85ebca6b)) >>> 0)
  let worldA: V3
  if (rnd() < 0.25) {
    // Rooted near a sunspot group (world position of the spot at cycle start).
    const sd = SPOT_LIST.dirs[Math.floor(rnd() * SPOT_LIST.dirs.length)]!
    const sw = sunToWorld(sd, cycleStart)
    worldA = norm([
      sw[0] + (rnd() - 0.5) * 0.16,
      sw[1] + (rnd() - 0.5) * 0.16,
      sw[2] + (rnd() - 0.5) * 0.16,
    ])
  } else if (rnd() < 0.72) {
    // Limb-hugging at birth so prominences read beyond the disc.
    const phi = rnd() * Math.PI * 2
    const y = (rnd() * 2 - 1) * 0.8
    const zx = Math.sqrt(Math.max(0.05, 1 - y * y - 0.12))
    worldA = norm([Math.cos(phi) > 0 ? zx : -zx, y, (rnd() - 0.5) * 0.7])
  } else {
    const y = (rnd() * 2 - 1) * 0.85
    const phi = rnd() * Math.PI * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    worldA = [r * Math.cos(phi), y, r * Math.sin(phi)]
  }
  const A = worldToSun(worldA, cycleStart)
  const theta = 0.1 + rnd() * 0.42
  const B = loopAt(A, rnd, theta)
  const height = theta * (0.4 + rnd() * 0.55)
  const o = slot * 16
  out.set([A[0], A[1], A[2], height], o)
  out.set([B[0], B[1], B[2], SLOT_PERIOD[slot]!], o + 4)
  out.set([rnd(), 0.02 + rnd() * 0.045, 0.55 + rnd() * 0.85, 0], o + 8)
  out.set([cycleStart, SLOT_PERIOD[slot]!, (rnd() - 0.5) * 2600, rnd()], o + 12)
}

function makeFtlStars() {
  const rnd = mulberry32(99)
  const a = new Float32Array(FTL_STARS * 4)
  for (let i = 0; i < FTL_STARS; i++) {
    const ang = rnd() * Math.PI * 2
    const rad = 0.1 + 1.5 * Math.sqrt(rnd())
    a.set([Math.cos(ang) * rad, Math.sin(ang) * rad, rnd(), rnd()], i * 4)
  }
  return a
}

// Eruption schedule: seeded events (11-18 s apart), closed-form in time so
// stills are reproducible. Each event erupts the flare loops rooted at its
// site; ejecting events also launch the CME particles from the same spot.
interface Eruption {
  start: number
  worldDir: V3
  eject: boolean
  seed: number
}
const ERUPTIONS: Eruption[] = (() => {
  const rnd = mulberry32(31337)
  const evs: Eruption[] = []
  let t = 6
  for (let k = 0; k < 160; k++) {
    const y = (rnd() * 2 - 1) * 0.72
    const zx = Math.sqrt(Math.max(0.2, 1 - y * y - 0.2))
    const dir = norm([rnd() < 0.5 ? -zx : zx, y, (rnd() - 0.5) * 0.9])
    evs.push({ start: t, worldDir: dir, eject: rnd() < 0.65, seed: rnd() })
    t += 11 + rnd() * 7
  }
  return evs
})()
// Manual on-demand eruption (window.__spike.erupt), seeded by trigger count.
let manualEruption: Eruption | null = null
let manualCount = 0

function eruptAt(time: number): {
  index: number
  start: number
  dir: V3
  flash: number
  eject: boolean
  seed: number
} {
  const ev =
    manualEruption && time >= manualEruption.start - 0.01 && time < manualEruption.start + 10
      ? manualEruption
      : [...ERUPTIONS].reverse().find((e) => time >= e.start - 0.01 && time < e.start + 10)
  if (!ev) return { index: -1, start: -1000, dir: [1, 0, 0] as V3, flash: 0, eject: false, seed: 0 }
  const age = time - ev.start
  const flash = age < 0 ? 0 : Math.min(age / 0.6, 1) * Math.exp(-Math.max(age - 0.6, 0) / 2.2)
  return {
    index: ERUPTIONS.indexOf(ev as Eruption),
    start: ev.start,
    dir: worldToSun(ev.worldDir, ev.start),
    flash,
    eject: ev.eject,
    seed: ev.seed,
  }
}
// The next event whose flare loops must already be in place (armed 6 s ahead).
function armedEruption(time: number): Eruption | undefined {
  if (manualEruption && time < manualEruption.start + 10) return manualEruption
  return ERUPTIONS.find((e) => e.start + 10 > time && e.start - 6 <= time)
}

// --- Planet scenes: slow orbiting camera, fixed sun direction in world space ---
export { PLANET_BODY, PLANET_DIST, SUN }
export const PLANET_SPIN: Record<number, number> = { 0: 0.01, 1: 0.02, 2: 0.05, 3: 0.045, 4: 0.04 }
export const PLANET_TILT: Record<number, number> = { 0: 0.12, 1: 0.44, 2: 0.05, 3: -0.45, 4: 0.49 }
// Initial spin phase (rad): puts Jupiter's Great Red Spot in view at the still time.
export const PLANET_SPIN0: Record<number, number> = { 2: 4.2 }
export const SUN_DIR: V3 = norm([0.75, 0.38, 0.42])
export function planetCam(t: number, body: number) {
  const az = 0.85 + t * 0.045
  const el = 0.16 + 0.05 * Math.sin(t * 0.02)
  const d = PLANET_DIST[body]!
  const pos: V3 = [
    d * Math.sin(az) * Math.cos(el),
    d * Math.sin(el),
    d * Math.cos(az) * Math.cos(el),
  ]
  const fwd = norm([-pos[0], -pos[1], -pos[2]])
  const right = norm(cross(fwd, [0, 1, 0]))
  const up = cross(right, fwd)
  return { pos, fwd, right, up }
}

// --- Galilean moons (must match planets.wgsl) --------------------------------
const MOON_RAD = [0.115, 0.1, 0.16, 0.155]
const MOON_ORB = [1.75, 2.05, 2.45, 2.85]
const MOON_SPD = [0.09, 0.065, 0.044, 0.031]
const MOON_PH = [0.7, 2.4, 4.1, 5.3]
const MOON_PLANE_TILT = (15 * Math.PI) / 180
const MOON_PHASE0 = 2.64
function moonOrbit() {
  const up: V3 = [0, 1, 0]
  const L = SUN_DIR
  const hl: V3 = [L[0], 0, L[2]]
  const hlLen = Math.hypot(hl[0], hl[1], hl[2]) || 1
  const h: V3 = [hl[0] / hlLen, 0, hl[2] / hlLen]
  const cb = Math.cos(MOON_PLANE_TILT)
  const sb = Math.sin(MOON_PLANE_TILT)
  const n = norm([up[0] * cb - h[0] * sb, up[1] * cb - h[1] * sb, up[2] * cb - h[2] * sb])
  const e1 = norm(cross(h, up))
  const e2 = cross(n, e1)
  return { e1, e2, n }
}
const MOON_BASIS = moonOrbit()
function moonWorld(k: number, t: number): V3 {
  const b = MOON_BASIS
  const a = MOON_PHASE0 + MOON_PH[k]! + t * MOON_SPD[k]! * 6.2831853
  const orb = MOON_ORB[k]!
  const wob = 0.012 * Math.sin(a * 3 + k)
  return [
    b.e1[0] * Math.cos(a) * orb + b.e2[0] * Math.sin(a) * orb + b.n[0] * wob,
    b.e1[1] * Math.cos(a) * orb + b.e2[1] * Math.sin(a) * orb + b.n[1] * wob,
    b.e1[2] * Math.cos(a) * orb + b.e2[2] * Math.sin(a) * orb + b.n[2] * wob,
  ]
}

// Find a time + camera for `transit(moonIndex)` so that moon's shadow lands
// on Jupiter's disc, well framed, isolated and not hidden behind the moon.
export function findMoonTransit(moonIndex: number): { time: number; camTime: number } {
  const k = Math.max(0, Math.min(3, Math.floor(moonIndex)))
  const camTime = 16
  const cam = planetCam(camTime, 2)
  const tanHalf = Math.tan((34 * Math.PI) / 360)
  const proj = (P: V3): [number, number] => {
    const v: V3 = [P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]]
    const z = dot(v, cam.fwd)
    return [dot(v, cam.right) / (z * tanHalf), dot(v, cam.up) / (z * tanHalf)]
  }
  const shadowPoint = (j: number, T: number): V3 | null => {
    const wc = moonWorld(j, T)
    const c = dot(wc, SUN_DIR)
    const b2 = dot(wc, wc) - c * c
    if (c <= 0 || b2 >= 1) return null
    const s = c - Math.sqrt(Math.max(1 - b2, 0))
    return [wc[0] - SUN_DIR[0] * s, wc[1] - SUN_DIR[1] * s, wc[2] - SUN_DIR[2] * s]
  }
  const scoreAt = (T: number): number => {
    const wc = moonWorld(k, T)
    const c = dot(wc, SUN_DIR)
    const b2 = dot(wc, wc) - c * c
    if (c <= 0 || b2 >= 1) return -1e9
    const s = c - Math.sqrt(Math.max(1 - b2, 0))
    const p: V3 = [wc[0] - SUN_DIR[0] * s, wc[1] - SUN_DIR[1] * s, wc[2] - SUN_DIR[2] * s]
    const vis = dot(p, cam.pos) - 1
    if (vis <= 0.15) return -1e9
    const pp = proj(p)
    const pw = proj(wc)
    const rDisc = Math.hypot(pp[0], pp[1])
    const sep = Math.hypot(pp[0] - pw[0], pp[1] - pw[1])
    const vv: V3 = [wc[0] - cam.pos[0], wc[1] - cam.pos[1], wc[2] - cam.pos[2]]
    const len = Math.hypot(vv[0], vv[1], vv[2])
    const rm = MOON_RAD[k]! / (Math.max(len, 0.1) * tanHalf)
    let others = 0
    for (let j = 0; j < 4; j++) {
      if (j === k) continue
      const pj = shadowPoint(j, T)
      if (!pj) continue
      if (dot(pj, cam.pos) - 1 <= 0.15) continue
      const q = proj(pj)
      if (Math.hypot(q[0], q[1]) < 0.68) others++
    }
    const target =
      -Math.abs(rDisc - 0.35) + Math.min(sep - rm * 2, 1) * 2 + Math.min(Math.max(vis, 0), 2) * 0.5
    return target - 5 * others
  }
  const period = 1 / MOON_SPD[k]!
  let bestScore = -1e9
  let bestT = 0
  const coarse = 0.05
  for (let T = 0; T < period * 10; T += coarse) {
    const sc = scoreAt(T)
    if (sc > bestScore) {
      bestScore = sc
      bestT = T
    }
  }
  for (let T = bestT - coarse; T <= bestT + coarse; T += 0.0025) {
    const sc = scoreAt(T)
    if (sc > bestScore) {
      bestScore = sc
      bestT = T
    }
  }
  return { time: bestT, camTime }
}

// --- getBodyScreen(): exact perspective silhouette of a framed sphere ------
export interface BodyScreen {
  x: number // CSS px, relative to the canvas left edge
  y: number // CSS px, relative to the canvas top edge
  r: number // CSS px radius (Saturn: the planet, not the rings)
}
function sphereScreen(
  ro: V3,
  fwd: V3,
  right: V3,
  up: V3,
  rad: number,
  tanHalf: number,
  cssW: number,
  cssH: number,
  lensX = 0,
  lensY = 0,
): BodyScreen {
  const f = (cssH * 0.5) / tanHalf
  const v: V3 = [-ro[0], -ro[1], -ro[2]]
  const cx = dot(v, right)
  const cy = dot(v, up)
  const cz = dot(v, fwd)
  const d2 = cx * cx + cy * cy + cz * cz
  const K = d2 - rad * rad
  // Silhouette conic in image-plane coordinates (u, v) in tan units:
  // A u^2 + B v^2 + C u v + D u + E v + F = 0.
  const A = cx * cx - K
  const B = cy * cy - K
  const Cc = 2 * cx * cy
  const D = 2 * cx * cz
  const E = 2 * cy * cz
  const F = cz * cz - K
  const det = 4 * A * B - Cc * Cc
  let u0 = 0
  let v0 = 0
  if (Math.abs(det) > 1e-12) {
    u0 = (Cc * E - 2 * B * D) / det
    v0 = (Cc * D - 2 * A * E) / det
  }
  const F0 = A * u0 * u0 + B * v0 * v0 + Cc * u0 * v0 + D * u0 + E * v0 + F
  const Kc = -F0
  const tr = A + B
  const diff = A - B
  const disc = Math.sqrt(Math.max(diff * diff + Cc * Cc, 0))
  const l1 = 0.5 * (tr + disc)
  const l2 = 0.5 * (tr - disc)
  const a = Kc / l1 > 0 ? Math.sqrt(Kc / l1) : 0
  const b = Kc / l2 > 0 ? Math.sqrt(Kc / l2) : 0
  return {
    x: cssW * 0.5 * (1 + lensX) + u0 * f,
    y: cssH * 0.5 * (1 - lensY) - v0 * f,
    r: 0.5 * (a + b) * f,
  }
}

export function createRenderer(
  api: Api,
  gpu: Gpu,
  sh: Shaders,
  opts: { size: readonly [number, number]; timer?: Timer; tonemap?: number; config?: RenderConfig },
) {
  const { effect, draw, compute, storage, target, sampler, texture } = api
  let cfg: RenderConfig = opts.config ?? ALTA_CONFIG
  let levels = cfg.bloomMips
  const timer = opts.timer
  const span = (name: string) => (timer ? { timer: timer.span(name) } : {})
  const samp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  })
  const earthSamp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
  } as any)
  // Sky map: equirect (wraps in longitude), full mip chain, max anisotropy.
  const skySamp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 16,
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
  } as any)
  const premul = { color: { src: 'one', dst: 'one' }, alpha: { src: 'one', dst: 'one' } } as const

  // --- Resources -----------------------------------------------------------
  const loops = new Float32Array(LOOPS * 16)
  const loopBuf = storage(gpu, loops.byteLength, 'read')
  let flareEvent = -2
  const refreshLoops = (time: number) => {
    let changed = false
    for (let slot = 0; slot < LOOPS - FLARE_LOOPS; slot++) {
      const period = SLOT_PERIOD[slot]!
      const cycle = Math.floor((time - SLOT_ANCHOR[slot]!) / period)
      if (cycle !== slotCycle[slot]) {
        slotCycle[slot] = cycle
        loopSpec(slot, cycle, SLOT_ANCHOR[slot]! + cycle * period, loops)
        changed = true
      }
    }
    if (changed) loopBuf.write(loops)
    return changed
  }
  refreshLoops(0)
  loopBuf.write(loops)
  const spotBuf = storage(gpu, SPOT_LIST.data.byteLength, 'read')
  spotBuf.write(SPOT_LIST.data)
  const particleBuf = storage(gpu, MAX_SUN_PARTICLES * 32, 'read-write')
  const ftlBuf = storage(gpu, FTL_STARS * 16, 'read-write')
  ftlBuf.write(makeFtlStars())

  const upload = (
    tex: V.Texture,
    data: Uint8Array,
    w: number,
    h: number,
    ch: number,
    levels?: MipLevel[],
  ) => {
    const q = gpu.gpu.queue
    ;(levels ?? mipChain(data, w, h, ch)).forEach((lv, i) => {
      q.writeTexture(
        { texture: tex.gpu, mipLevel: i },
        lv.data as unknown as AllowSharedBufferSource,
        { bytesPerRow: lv.w * ch, rowsPerImage: lv.h },
        [lv.w, lv.h],
      )
    })
  }
  const mips = (w: number, h: number) => Math.floor(Math.log2(Math.max(w, h))) + 1
  let dayTex = texture(gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'rgba8unorm-srgb',
    usage: ['texture_binding', 'copy_dst'],
    label: 'earth-day-placeholder',
  })
  let oceanTex = texture(gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
    label: 'earth-ocean-placeholder',
  })
  let cloudsTex = texture(gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
    label: 'earth-clouds-placeholder',
  })
  // Planet maps: colour = sRGB, height/clouds = linear. 1x1 placeholders until loaded.
  const PLANET_TEX_SRGB: Record<PlanetTexKey, boolean> = {
    lunaTex: true,
    lunaHeight: false,
    marsTex: true,
    marsHeight: false,
    jupiterTex: true,
    saturnTex: true,
    ringTex: true,
    neptuneTex: true,
    ioTex: true,
    europaTex: true,
    ganymedeTex: true,
    callistoTex: true,
  }
  const PLANET_TEX_FLAT: Record<PlanetTexKey, number> = {
    lunaTex: 120,
    lunaHeight: 128,
    marsTex: 120,
    marsHeight: 128,
    jupiterTex: 120,
    saturnTex: 120,
    ringTex: 0,
    neptuneTex: 120,
    ioTex: 120,
    europaTex: 120,
    ganymedeTex: 120,
    callistoTex: 120,
  }
  const planetTex = {} as Record<PlanetTexKey, V.Texture>
  for (const k of Object.keys(PLANET_TEX_SRGB) as PlanetTexKey[]) {
    planetTex[k] = texture(gpu, {
      kind: '2d',
      size: [1, 1],
      format: PLANET_TEX_SRGB[k] ? 'rgba8unorm-srgb' : 'rgba8unorm',
      usage: ['texture_binding', 'copy_dst'],
      label: `${k}-placeholder`,
    })
    const v = PLANET_TEX_FLAT[k]
    upload(planetTex[k], new Uint8Array([v, v, v, k === 'ringTex' ? 0 : 255]), 1, 1, 4)
  }
  upload(dayTex, new Uint8Array([20, 40, 80, 0]), 1, 1, 4)
  upload(cloudsTex, new Uint8Array([0]), 1, 1, 1)
  upload(oceanTex, new Uint8Array([255]), 1, 1, 1)
  // Sky map placeholder: black with alpha 0 -> the shader treats it as "no map"
  // and keeps the full procedural starfield until a real map is bound.
  let skyTex = texture(gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'rgba8unorm-srgb',
    usage: ['texture_binding', 'copy_dst'],
    label: 'sky-placeholder',
  })
  upload(skyTex, new Uint8Array([0, 0, 0, 0]), 1, 1, 4)

  // --- Pipelines -----------------------------------------------------------
  const sunFx = effect(gpu, sh.sun, {
    label: 'sun',
    set: { spotsBuf: spotBuf, skyTex, skySamp },
  })
  const sunSim = compute(gpu, sh.sunSim, {
    label: 'sun-sim',
    set: {
      params: {
        time: 0,
        spin: 0,
        cmeStart: -1000,
        cmeDur: CME_DUR,
        loopParticles: LOOPS * cfg.arcPerLoop,
        count: LOOPS * cfg.arcPerLoop + cfg.cmeCount,
        perLoop: cfg.arcPerLoop,
        white: 6500,
        cmeDir: [1, 0, 0, 0],
        gains: [1, 1, 1, 1],
        erupt: [-1000, 0, 0, 0],
      },
      loops: loopBuf,
      particles: particleBuf,
    },
  })
  const sunLoops = draw(gpu, {
    shader: sh.sunLoops,
    vertices: 84 * 6,
    instances: LOOPS * 3,
    blend: premul,
    label: 'sun-loops',
    set: {
      params: {
        time: 0,
        spin: 0,
        aspect: 1,
        tanHalf: 0.36,
        radiance: 9,
        white: 6500,
        pad0: 0,
        pad1: 0,
        erupt: [-1000, 0, 0, 1],
        camPos: [0, 0, SUN.dist, 0],
        camRight: [1, 0, 0, 0],
        camUp: [0, 1, 0, 0],
        camFwd: [0, 0, -1, 0],
        lens: [0, 0, 0, 0],
      },
      loops: loopBuf,
    },
  })
  const sunParticles = draw(gpu, {
    shader: sh.sunParticles,
    vertices: 6,
    instances: MAX_SUN_PARTICLES,
    blend: premul,
    label: 'sun-particles',
    set: {
      view: {
        aspect: 1,
        tanHalf: 0.36,
        dist: SUN.dist,
        pad: 0,
        camPos: [0, 0, SUN.dist, 0],
        camRight: [1, 0, 0, 0],
        camUp: [0, 1, 0, 0],
        camFwd: [0, 0, -1, 0],
        lens: [0, 0, 0, 0],
      },
      particles: particleBuf,
    },
  })
  const pulsarFx = effect(gpu, sh.pulsar, {
    label: 'pulsar',
    set: { skyTex, skySamp },
  })
  const SEGMENTS = 128
  const LINES = 2 * 7
  const pulsarLines = draw(gpu, {
    shader: sh.pulsarLines,
    vertices: SEGMENTS * 6,
    instances: LINES,
    blend: premul,
    label: 'pulsar-lines',
  })
  const earthFx = effect(gpu, sh.earth, {
    label: 'earth',
    set: {
      samp: earthSamp,
      day: dayTex,
      ocean: oceanTex,
      clouds: cloudsTex,
      skyTex,
      skySamp,
    },
  })
  const planetsFx = effect(gpu, sh.planets, {
    label: 'planets',
    set: { samp: earthSamp, ...planetTex, skyTex, skySamp, dayTex, oceanTex, cloudsTex },
  })
  const mapBuf = storage(gpu, 9 * 2 * 16, 'read')
  // The layout buffer only changes on resize (the adapter caches it): upload when the object changes.
  let mapData: Float32Array<ArrayBuffer> | null = null
  const mapFx = effect(gpu, sh.map, {
    label: 'map',
    set: {
      samp: earthSamp,
      skyTex,
      skySamp,
      bodies: mapBuf,
      dayTex,
      oceanTex,
      cloudsTex,
      marsTex: planetTex.marsTex,
      jupiterTex: planetTex.jupiterTex,
      saturnTex: planetTex.saturnTex,
      neptuneTex: planetTex.neptuneTex,
      lunaTex: planetTex.lunaTex,
      ringTex: planetTex.ringTex,
    },
  })
  const ftlSim = compute(gpu, sh.ftlSim, {
    label: 'ftl-sim',
    set: { params: { dt: 0, velocity: 0, count: cfg.ftlStars, frameIndex: 0 }, stars: ftlBuf },
  })
  const ftlStars = draw(gpu, {
    shader: sh.ftlStars,
    vertices: 6,
    instances: FTL_STARS,
    blend: premul,
    label: 'ftl-stars',
    set: {
      view: {
        aspect: 1,
        tanHalf: 0.6,
        velocity: 0,
        pad: 0,
        resolution: [1, 1],
        pad1: [0, 0],
        camRight: [1, 0, 0, 0],
        camUp: [0, 1, 0, 0],
        camFwd: [0, 0, -1, 0],
        lens: [0, 0, 0, 0],
      },
      stars: ftlBuf,
    },
  })
  const ftlBg = effect(gpu, sh.ftlBg, {
    label: 'ftl-bg',
    set: { skyTex, skySamp },
  })
  const haze = effect(gpu, sh.haze, {
    label: 'haze',
    set: {
      samp,
      params: {
        time: 0,
        aspect: 1,
        burst: 0,
        pad: 0,
        warpC: [0, 0, 0, 0],
        warpP: [0, 0, 0, 0],
      },
    },
  })
  const ftlBlurH = effect(gpu, sh.ftlBlur, {
    label: 'ftl-blur-h',
    set: { samp, params: { texel: [1, 1], dir: [1, 0] } },
  })
  const ftlBlurV = effect(gpu, sh.ftlBlur, {
    label: 'ftl-blur-v',
    set: { samp, params: { texel: [1, 1], dir: [0, 1] } },
  })
  const downs = Array.from({ length: MAX_BLOOM_MIPS }, (_, i) =>
    effect(gpu, sh.bloomDown, {
      label: `bloom-down-${i}`,
      set: { samp, params: { texel: [1, 1], karis: i === 0 ? 1 : 0, pad: 0 } },
    }),
  )
  const ups = Array.from({ length: MAX_BLOOM_MIPS - 1 }, (_, i) =>
    effect(gpu, sh.bloomUp, {
      label: `bloom-up-${i}`,
      set: { samp, params: { texel: [1, 1], radius: 1, weight: 1 } },
    }),
  )
  const blend = effect(gpu, sh.blend, { label: 'blend', set: { samp, blend: { t: 0 } } })
  const composite = effect(gpu, sh.composite, {
    label: 'composite',
    set: {
      samp,
      params: {
        aspect: 1,
        bloom: 0,
        exposure: 1,
        flash: 0,
        edgeBlur: 0,
        edgeStart: FTL_EDGE_START,
        time: 0,
        pad: 0,
        glare: [0.5, 0.5, 0, 0],
        glareTint: [1, 1, 1, 0.2],
        tonemap: 0,
        saturation: 1,
        bloomNorm: 1 / levels,
        veilR: 0.04,
      },
    },
  })
  const fxaa = effect(gpu, sh.fxaa, {
    label: 'fxaa',
    set: { samp, params: { texel: [1, 1], threshold: 0.0312, pad: 0 } },
  })

  // --- Size-dependent targets ----------------------------------------------
  type T = {
    scene: Target
    sceneA: Target
    sceneB: Target
    hazed: Target
    blurA: Target
    blurB: Target
    ldr: Target
    down: Target[]
    up: Target[]
  }
  let size: [number, number] = [opts.size[0], opts.size[1]]
  let tg: T

  const mk = (s: readonly [number, number], label: string) =>
    target(gpu, { size: s, format: HDR, label })
  const makeTargets = (): T => {
    const lv = (i: number): [number, number] => [
      Math.max(1, Math.round(size[0] / 2 ** (i + 1))),
      Math.max(1, Math.round(size[1] / 2 ** (i + 1))),
    ]
    return {
      scene: mk(size, 'scene'),
      sceneA: mk(size, 'scene-a'),
      sceneB: mk(size, 'scene-b'),
      hazed: mk(size, 'hazed'),
      blurA: mk(
        cfg.ftlBlurHalf
          ? [Math.max(1, Math.ceil(size[0] / 2)), Math.max(1, Math.ceil(size[1] / 2))]
          : size,
        'blur-a',
      ),
      blurB: mk(
        cfg.ftlBlurHalf
          ? [Math.max(1, Math.ceil(size[0] / 2)), Math.max(1, Math.ceil(size[1] / 2))]
          : size,
        'blur-b',
      ),
      ldr: target(gpu, { size, format: 'rgba8unorm', label: 'ldr' }),
      down: Array.from({ length: levels }, (_, i) => mk(lv(i), `down-${i}`)),
      up: Array.from({ length: levels - 1 }, (_, i) => mk(lv(i), `up-${i}`)),
    }
  }
  const destroyTargets = (t: T) => {
    for (const x of [
      t.scene,
      t.sceneA,
      t.sceneB,
      t.hazed,
      t.blurA,
      t.blurB,
      t.ldr,
      ...t.down,
      ...t.up,
    ])
      (x as unknown as { destroy?: () => void }).destroy?.()
  }
  const bind = () => {
    haze.set({ scene: tg.scene })
    // Half-res targets (Baja) halve the tap spacing: same kernel size in screen px.
    const bs = cfg.ftlBlurHalf ? FTL_BLUR_STRIDE / 2 : FTL_BLUR_STRIDE
    ftlBlurH.set({ src: tg.hazed, params: { texel: tg.blurA.texelSize, dir: [bs, 0] } })
    ftlBlurV.set({ src: tg.blurA, params: { texel: tg.blurB.texelSize, dir: [0, bs] } })
    for (let i = 0; i < levels; i++) {
      const src = i === 0 ? tg.hazed : tg.down[i - 1]!
      downs[i]!.set({ src, params: { texel: src.texelSize } })
    }
    // up[i] = down[i] + tent(up[i+1]); the coarsest up reads down[last].
    for (let i = 0; i < levels - 1; i++) {
      const low = i === levels - 2 ? tg.down[levels - 1]! : tg.up[i + 1]!
      ups[i]!.set({ low, cur: tg.down[i]!, params: { texel: low.texelSize, radius: 1, weight: 1 } })
    }
    blend.set({ a: tg.sceneA, b: tg.sceneB })
    composite.set({
      scene: tg.hazed,
      bloomTex: tg.up[0]!,
      blurTex: tg.blurB,
      params: { aspect: size[0] / size[1], bloomNorm: 1 / levels },
    })
    fxaa.set({ src: tg.ldr, params: { texel: [1 / size[0], 1 / size[1]] } })
    ftlStars.set({ view: { resolution: [size[0], size[1]], aspect: size[0] / size[1] } })
  }
  tg = makeTargets()
  bind()

  // --- Earth camera (fixed framing) ----------------------------------------
  const earthCam = (() => {
    const pos: V3 = [0, 0.32, 3.75]
    const fwd = norm([-pos[0], -pos[1], -pos[2]])
    const right = norm(cross(fwd, [0, 1, 0]))
    const up = cross(right, fwd)
    const sun = norm([1.0, 0.2, -0.5])
    const north = norm([-0.2, 0.96, 0.2])
    const prime = norm(cross([0, 0, 1], north).map((x) => -x))
    const east = cross(north, prime)
    const v0 = norm(pos)
    // Spin so that longitude +18E faces the camera.
    const spin0 = Math.atan2(dot(v0, east), dot(v0, prime)) - (18 * Math.PI) / 180
    return { pos, fwd, right, up, sun, north, prime, spin0 }
  })()

  // --- Frame ---------------------------------------------------------------
  let frameIndex = 0
  const tanOf = (deg: number) => Math.tan((deg * Math.PI) / 360)
  let bodyScreen: BodyScreen | null = null

  // --- Sunset test camera (window.__spike.sunset) -----------------------------
  // Looks at the body centre with the Sun `offDeg` inside the geometric limb,
  // above the body: only limb refraction (and the sliver of disc that clears the
  // limb) can show it. Sun centre sits at theta_limb - offDeg from the view axis.
  const SUNSET_OFF_DEG: Record<number | 'earth', number> = {
    earth: 0.45,
    1: 1.0,
    2: 1.2,
    3: 1.2,
    4: 2.6,
  }
  const sunsetBasis = (L: V3, dist: number, offDeg: number) => {
    const phi = Math.asin(Math.min(1 / dist, 1)) - (offDeg * Math.PI) / 180
    const lp = L[1]
    const P = norm([-L[0] * lp, 1 - L[1] * lp, -L[2] * lp]) // world up, perpendicular to L
    const fwd = norm([
      L[0] * Math.cos(phi) - P[0] * Math.sin(phi),
      L[1] * Math.cos(phi) - P[1] * Math.sin(phi),
      L[2] * Math.cos(phi) - P[2] * Math.sin(phi),
    ])
    const pos: V3 = [-fwd[0] * dist, -fwd[1] * dist, -fwd[2] * dist]
    const right = norm(cross(fwd, [0, 1, 0]))
    const up = cross(right, fwd)
    return { pos, fwd, right, up }
  }
  const earthSunsetCache = new Map<number, typeof earthCam>()
  const orbitFor = (st: RenderState, id: SceneId): OrbitPose | undefined => st.orbit?.[id]
  const earthCamFor = (st: RenderState): typeof earthCam => {
    if (!st.sunset) {
      const orb = orbitFor(st, 'tierra')
      if (orb) {
        const cam = orbitCamera(orb)
        return { ...earthCam, pos: cam.pos, fwd: cam.fwd, right: cam.right, up: cam.up }
      }
      return earthCam
    }
    const off = st.sunsetOffDeg ?? SUNSET_OFF_DEG.earth
    let c = earthSunsetCache.get(off)
    if (!c) {
      const b = sunsetBasis(earthCam.sun, 4.6, off) // farther than the default framing: room for the Sun above the limb
      const east = cross(earthCam.north, earthCam.prime)
      const v0 = norm(b.pos)
      // Same longitude (+18E) faces the camera as in the default framing.
      const spin0 = Math.atan2(dot(v0, east), dot(v0, earthCam.prime)) - (18 * Math.PI) / 180
      c = { ...earthCam, ...b, spin0 }
      earthSunsetCache.set(off, c)
    }
    return c
  }
  const planetCamFor = (st: RenderState, body: number, id: SceneId) => {
    if (st.sunset)
      return sunsetBasis(SUN_DIR, PLANET_DIST[body]!, st.sunsetOffDeg ?? SUNSET_OFF_DEG[body] ?? 1)
    const orb = orbitFor(st, id)
    return orb ? orbitCamera(orb) : planetCam(st.camTime ?? st.time, body)
  }
  const sunCamFor = (st: RenderState) =>
    orbitCamera(orbitFor(st, 'sol') ?? { az: 0, el: 0, dist: SUN.dist })
  const pulsarCamFor = (st: RenderState) =>
    orbitCamera(orbitFor(st, 'pulsar') ?? { az: 0, el: 0, dist: PULSAR.dist })
  const ftlCamFor = (st: RenderState) => {
    const orb = orbitFor(st, 'ftl') ?? { az: 0, el: 0, dist: 0 }
    return orbitCamera({ az: orb.az, el: orb.el, dist: 0 }, false)
  }
  const lensOf = (st: RenderState) => ({
    lx: st.view?.lensX ?? 0,
    ly: st.view?.lensY ?? 0,
    fit: st.view?.fit ?? 1,
  })
  const sceneTanHalf = (id: SceneId, st: RenderState) => {
    if (id === 'ftl') return tanOf(st.fovDeg)
    return tanOf(sceneBaseFov(id)) * lensOf(st).fit
  }
  const projectUv = (
    cam: { fwd: V3; right: V3; up: V3 },
    dir: V3,
    aspect: number,
    tanHalf: number,
    lensX: number,
    lensY: number,
  ): [number, number] | null => {
    const z = dot(dir, cam.fwd)
    if (z <= 0.05) return null
    const nx = dot(dir, cam.right) / (z * aspect * tanHalf) + lensX
    const ny = dot(dir, cam.up) / (z * tanHalf) + lensY
    return [(nx + 1) * 0.5, (1 - ny) * 0.5]
  }

  const glareFor = (id: SceneId, aspect: number, st: RenderState): [number, number] | null => {
    const { lx, ly } = lensOf(st)
    const th = sceneTanHalf(id, st)
    if (id === 'sol' || id === 'pulsar') {
      // The body sits at the principal point (the free-area centre).
      return [(lx + 1) * 0.5, (1 - ly) * 0.5]
    }
    if (id === 'tierra') {
      return projectUv(earthCamFor(st), earthCam.sun, aspect, th, lx, ly)
    }
    const body = PLANET_BODY[id]
    if (body !== undefined) {
      return projectUv(planetCamFor(st, body, id), SUN_DIR, aspect, th, lx, ly)
    }
    return null
  }

  // Loop prominences are continuous ribbons (sunLoops); the particle buffer only carries the CME.
  const sunParticleCount = () => cfg.cmeCount

  const updateScene = (id: SceneId, st: RenderState) => {
    const aspect = size[0] / size[1]
    if (id === 'sol') {
      const { lx, ly } = lensOf(st)
      const tanHalf = sceneTanHalf('sol', st)
      const cam = sunCamFor(st)
      const cme = eruptAt(st.time)
      const spin = st.time * SPIN_RATE
      refreshLoops(st.time)
      // Arm the flare loops at the next eruption site a few seconds ahead so
      // the eruption is visibly caused by a mature loop rooted there.
      const armed = armedEruption(st.time)
      const armKey = armed ? armed.start : -1
      if (armKey !== flareEvent) {
        flareEvent = armKey
        if (armed) {
          const rnd = mulberry32(9000 + Math.floor(armed.seed * 1e6))
          const dirSun = worldToSun(armed.worldDir, armed.start)
          for (let k = 0; k < FLARE_LOOPS; k++) {
            const i = LOOPS - FLARE_LOOPS + k
            const A = norm([
              dirSun[0] + (rnd() - 0.5) * 0.14,
              dirSun[1] + (rnd() - 0.5) * 0.14,
              dirSun[2] + (rnd() - 0.5) * 0.14,
            ])
            const theta = 0.12 + 0.16 * rnd()
            const B = loopAt(A, rnd, theta)
            const period = 36
            const o = i * 16
            loops.set([A[0], A[1], A[2], theta * 0.85], o)
            loops.set([B[0], B[1], B[2], period], o + 4)
            loops.set([rnd(), 0.016, 1.25, 1], o + 8)
            loops.set([armed.start - period * 0.5, period, 300, rnd()], o + 12)
          }
          loopBuf.write(loops)
        }
      }
      sunFx.set({
        params: {
          time: st.time,
          aspect,
          tanHalf,
          dist: Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]),
          spin,
          flash: cme.flash,
          white: 6500,
          radiance: 9,
          flashDir: [cme.dir[0], cme.dir[1], cme.dir[2], 0],
          quality: [cfg.coronaSteps, 0, 0, 0],
          camPos: [...cam.pos, 0],
          camRight: [...cam.right, 0],
          camUp: [...cam.up, 0],
          camFwd: [...cam.fwd, 0],
          lens: [lx, ly, 0, 0],
        },
      })
      // Fewer particles keep the same energy: each one is brighter and a bit larger.
      const cmeGain = BASE_CME / cfg.cmeCount
      sunLoops.set({
        params: {
          time: st.time,
          spin,
          aspect,
          tanHalf,
          radiance: 9,
          white: 6500,
          pad0: 0,
          pad1: 0,
          erupt: [cme.start, cme.eject ? 1 : 0, cme.seed, 1],
          camPos: [...cam.pos, 0],
          camRight: [...cam.right, 0],
          camUp: [...cam.up, 0],
          camFwd: [...cam.fwd, 0],
          lens: [lx, ly, 0, 0],
        },
      })
      sunSim.set({
        params: {
          time: st.time,
          spin,
          cmeStart: cme.eject ? cme.start + 1.1 : -1000,
          cmeDur: CME_DUR,
          loopParticles: 0,
          count: cfg.cmeCount,
          perLoop: 1,
          cmeDir: [cme.dir[0], cme.dir[1], cme.dir[2], cme.flash],
          gains: [1, cmeGain, 1, cmeGain ** 0.25],
          erupt: [cme.start, cme.eject ? 1 : 0, cme.seed, 1],
        },
      })
      sunParticles.set({
        view: {
          aspect,
          tanHalf,
          camPos: [...cam.pos, 0],
          camRight: [...cam.right, 0],
          camUp: [...cam.up, 0],
          camFwd: [...cam.fwd, 0],
          lens: [lx, ly, 0, 0],
        },
      })
    } else if (id === 'pulsar') {
      const { lx, ly } = lensOf(st)
      const tanHalf = sceneTanHalf('pulsar', st)
      const cam = pulsarCamFor(st)
      const ps = st.pulsar ?? PULSAR_DEFAULT_STATE
      // Spin axis from user tilts: tilt about camera X, then about world Y.
      const txr = (ps.axisTiltX * Math.PI) / 180
      const tyr = (ps.axisTiltY * Math.PI) / 180
      const vAfterX: V3 = [0, Math.cos(txr), Math.sin(txr)]
      const omega = rotYSun(vAfterX, tyr)
      const phase = (st.time * Math.PI * 2) / Math.max(ps.spinPeriod, 0.05)
      pulsarFx.set({
        params: {
          time: st.time,
          aspect,
          tanHalf,
          dist: PULSAR.dist,
          phase,
          incl: 0.9,
          compactness: 0.42,
          thetaE: PULSAR_THETA_E * Math.sqrt(cfg.hazeStrength),
          beamCore: 0.035,
          beamHalo: 0.16,
          beamLen: 12,
          radiance: 6,
          omega: [omega[0], omega[1], omega[2], 0],
          temp: st.pulsar ? ps.tempK : (st.starK ?? PULSAR_K),
          diskI: (ps.diskIntensity / 100) * 1.5,
          diskOn: ps.disk ? 1 : 0,
          pad2: 0,
          camPos: [...cam.pos, 0],
          camRight: [...cam.right, 0],
          camUp: [...cam.up, 0],
          camFwd: [...cam.fwd, 0],
          lens: [lx, ly, 0, 0],
        },
      })
      pulsarLines.set({
        params: {
          time: st.time,
          aspect,
          tanHalf,
          dist: Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]),
          phase,
          incl: 0.9,
          thetaE: PULSAR_THETA_E * Math.sqrt(cfg.hazeStrength),
          widthPx: 0.9,
          resolution: [size[0], size[1]],
          radiance: 6,
          pad1: 0,
          omega: [omega[0], omega[1], omega[2], 0],
          camPos: [...cam.pos, 0],
          camRight: [...cam.right, 0],
          camUp: [...cam.up, 0],
          camFwd: [...cam.fwd, 0],
          lens: [lx, ly, 0, 0],
        },
      })
    } else if (PLANET_BODY[id] !== undefined) {
      const body = PLANET_BODY[id]!
      const ct = st.camTime ?? st.time
      const { lx, ly } = lensOf(st)
      const cam = planetCamFor(st, body, id)
      planetsFx.set({
        params: {
          time: st.time,
          aspect,
          tanHalf: sceneTanHalf(id, st),
          body,
          radiance: 2.0,
          spin: ct * PLANET_SPIN[body]! + (PLANET_SPIN0[body] ?? 0),
          tilt: PLANET_TILT[body]!,
          refr: cfg.hazeStrength,
          sunDir: [...SUN_DIR, 0],
          camPos: [...cam.pos, 0],
          camRight: [...cam.right, 0],
          camUp: [...cam.up, 0],
          camFwd: [...cam.fwd, 0],
          quality: [cfg.atmoViewSteps, cfg.atmoLightSteps, 0, 0],
          lens: [lx, ly, 0, 0],
        },
      })
    } else if (id === 'map') {
      mapFx.set({
        params: {
          time: st.time,
          aspect,
          selected: st.map?.selected ?? 0,
          highlight: st.map?.highlight ?? -1,
          moon: st.map?.moon ?? 1,
          // Sky lens: a little wider than the body scenes' field (53 degrees vertical in landscape,
          // they use 34-40), so the Milky Way reads at a distance behind the system; on a portrait
          // screen the width keeps a field like that, so the stars do not swell on a phone.
          pad0: Math.min(Math.max(0.5, 0.42 / aspect), 1),
          pad1: 0,
          pad2: 0,
        },
      })
      if (st.map && st.map.data !== mapData) {
        mapBuf.write(st.map.data)
        mapData = st.map.data
      }
    } else if (id === 'tierra') {
      const c = earthCamFor(st)
      const { lx, ly } = lensOf(st)
      earthFx.set({
        params: {
          time: st.time,
          aspect,
          tanHalf: sceneTanHalf('tierra', st),
          sunE: 3.2,
          spin: c.spin0 + st.time * 0.004,
          cloudDrift: st.time * 0.0015,
          cityGain: 0.35,
          starGain: 0.28,
          camPos: [...c.pos, 0],
          camRight: [...c.right, 0],
          camUp: [...c.up, 0],
          camFwd: [...c.fwd, 0],
          sunDir: [...c.sun, 0],
          north: [...c.north, 0],
          prime: [...c.prime, 0],
          quality: [cfg.atmoViewSteps, cfg.atmoLightSteps, cfg.hazeStrength, 0],
          lens: [lx, ly, 0, 0],
        },
      })
    } else {
      const { lx, ly } = lensOf(st)
      const tanHalf = tanOf(st.fovDeg)
      const cam = ftlCamFor(st)
      const basis = {
        camRight: [...cam.right, 0],
        camUp: [...cam.up, 0],
        camFwd: [...cam.fwd, 0],
        // lens.z = Distorsion strength: 0 turns off aberration/Doppler.
        lens: [lx, ly, cfg.hazeStrength, 0] as [number, number, number, number],
      }
      ftlBg.set({
        params: { aspect, tanHalf, velocity: st.velocity, scroll: st.scroll, ...basis },
      })
      ftlStars.set({
        view: { aspect, tanHalf, velocity: st.velocity, pad: cfg.hazeStrength, ...basis },
      })
      ftlSim.set({
        params: { dt: st.dt, velocity: st.velocity, count: cfg.ftlStars, frameIndex: frameIndex++ },
      })
    }
  }

  const drawScene = (f: Frame, id: SceneId, out: Target, name: string) => {
    f.pass({ target: out, clear: CLEAR, ...span(name) }, (p) => {
      if (id === 'sol') {
        p.draw(sunFx)
        if (cfg.particles) {
          p.draw(sunLoops)
          p.draw(sunParticles, { instances: sunParticleCount() })
        }
      } else if (id === 'pulsar') {
        p.draw(pulsarFx)
        p.draw(pulsarLines)
      } else if (PLANET_BODY[id] !== undefined) {
        p.draw(planetsFx)
      } else if (id === 'tierra') {
        p.draw(earthFx)
      } else if (id === 'map') {
        p.draw(mapFx)
      } else {
        p.draw(ftlBg)
        p.draw(ftlStars, { instances: cfg.ftlStars })
      }
    })
  }

  const computeScene = (f: Frame, id: SceneId) => {
    if (id === 'sol' && cfg.particles)
      f.computePass((p) => p.dispatch(sunSim, Math.ceil(sunParticleCount() / 64)))
    if (id === 'ftl') f.computePass((p) => p.dispatch(ftlSim, Math.ceil(cfg.ftlStars / 64)))
  }

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t

  function computeBodyScreen(st: RenderState, cssW: number, cssH: number): BodyScreen | null {
    if (
      st.a === 'ftl' ||
      st.a === 'map' ||
      st.b === 'ftl' ||
      st.velocity > 0 ||
      (st.b !== undefined && st.mix > 0 && st.mix < 1)
    ) {
      return null
    }
    const { lx, ly } = lensOf(st)
    const tanHalf = sceneTanHalf(st.a, st)
    if (st.a === 'sol') {
      const c = sunCamFor(st)
      return sphereScreen(c.pos, c.fwd, c.right, c.up, 1, tanHalf, cssW, cssH, lx, ly)
    }
    if (st.a === 'pulsar') {
      const robs = 1 / Math.sqrt(1 - 0.42)
      const c = pulsarCamFor(st)
      return sphereScreen(c.pos, c.fwd, c.right, c.up, robs, tanHalf, cssW, cssH, lx, ly)
    }
    if (st.a === 'tierra') {
      const c = earthCamFor(st)
      return sphereScreen(c.pos, c.fwd, c.right, c.up, 1, tanHalf, cssW, cssH, lx, ly)
    }
    const body = PLANET_BODY[st.a]
    if (body !== undefined) {
      const cam = planetCamFor(st, body, st.a)
      return sphereScreen(cam.pos, cam.fwd, cam.right, cam.up, 1, tanHalf, cssW, cssH, lx, ly)
    }
    return null
  }

  let lastTime = 0
  function render(f: Frame, out: Target, st: RenderState) {
    lastTime = st.time
    const ids: SceneId[] = st.b && st.mix > 0 ? [st.a, st.b] : [st.a]
    for (const id of ids) {
      updateScene(id, st)
      computeScene(f, id)
    }
    const mixing = ids.length === 2
    if (!mixing) {
      drawScene(f, ids[0]!, tg.scene, 'scene')
    } else {
      drawScene(f, ids[0]!, tg.sceneA, 'scene-a')
      drawScene(f, ids[1]!, tg.sceneB, 'scene-b')
      blend.set({ blend: { t: st.mix } })
      f.pass({ target: tg.scene, clear: CLEAR, ...span('blend') }, (p) => p.draw(blend))
    }

    const la = LOOK[st.a]
    const lb = st.b ? LOOK[st.b] : la
    const m = mixing ? st.mix : 0
    const aspect = size[0] / size[1]

    const ftlW = (st.a === 'ftl' ? 1 - m : 0) + (st.b === 'ftl' ? m : 0)
    const v = st.velocity * ftlW
    // Warp-bubble wall: just outside the frame edge, in edge coordinates (1 =
    // middle of an edge, ~1.19 = corner), so it does not depend on the FOV.
    const ringOn = cfg.motion && cfg.ftlRing && cfg.hazeStrength > 0 && v > 0.001
    const chromaUv = 0.75 / size[1]

    // The haze pass carries the FTL exit burst (so it blooms) and the
    // warp-bubble lens ring; background lensing is per ray in the scene
    // shaders (cfg.hazeStrength is passed to them).
    haze.set({
      params: {
        time: st.time,
        aspect,
        burst: st.flash,
        pad: 0,
        warpC: [0, 0, 0, ringOn ? 3 : 0],
        warpP: [ringOn ? v : 0, FTL_EDGE_START, 0, chromaUv],
      },
    })
    f.pass({ target: tg.hazed, clear: CLEAR, ...span('haze') }, (p) => p.draw(haze))
    // Edge blur (separable, full or half res) only while moving under motion.
    const blurOn = cfg.motion && v > 0.001
    if (blurOn) {
      f.pass({ target: tg.blurA, clear: CLEAR, ...span('ftlblur-h') }, (p) => p.draw(ftlBlurH))
      f.pass({ target: tg.blurB, clear: CLEAR, ...span('ftlblur-v') }, (p) => p.draw(ftlBlurV))
    }
    // Bloom contributes nothing at 0 %: skip the whole pyramid.
    const bloomMix = lerp(la.bloom, lb.bloom, m) * cfg.bloomGain
    if (bloomMix > 0) {
      for (let i = 0; i < levels; i++)
        f.pass({ target: tg.down[i]!, clear: CLEAR, ...span(`down${i}`) }, (p) => p.draw(downs[i]!))
      for (let i = levels - 2; i >= 0; i--) {
        f.pass({ target: tg.up[i]!, clear: CLEAR, ...span(`up${i}`) }, (p) => p.draw(ups[i]!))
      }
    }

    // Lens glare follows the dominant light source.
    const ga = glareFor(st.a, aspect, st)
    const gb = st.b ? glareFor(st.b, aspect, st) : ga
    const wa = ga ? 1 - m : 0
    const wb = gb ? m : 0
    const gpos = (m < 0.5 ? ga : gb) ?? ga ?? gb ?? [0.5, 0.5]
    const veil = (la.veil * wa + lb.veil * wb) * cfg.veilGain
    const burst = (la.burst * wa + lb.burst * wb) * cfg.veilGain
    const dominant = m < 0.5 ? la : lb
    const domId = m < 0.5 ? st.a : (st.b ?? st.a)
    const tint =
      domId === 'pulsar' ? blackbodyRGB(st.pulsar?.tempK ?? st.starK ?? PULSAR_K) : dominant.tint

    composite.set({
      params: {
        aspect,
        bloom: bloomMix,
        exposure:
          Math.exp(lerp(Math.log(la.exposure), Math.log(lb.exposure), m)) *
          2 ** (st.adaptEV ?? 0) *
          cfg.exposure,
        flash: st.flash * 0.04,
        edgeBlur: cfg.motion ? v : 0,
        edgeStart: FTL_EDGE_START,
        time: st.time,
        pad: 0,
        glare: [gpos[0], gpos[1], veil, burst],
        glareTint: [...tint, dominant.spike * cfg.veilGain],
        tonemap: opts.tonemap ?? lerp(la.tonemap, lb.tonemap, m),
        saturation: lerp(la.saturation, lb.saturation, m),
        veilR: dominant.veilR,
      },
    })
    const compTarget = cfg.fxaa ? tg.ldr : out
    f.pass({ target: compTarget, clear: [0, 0, 0, 1], ...span('composite') }, (p) =>
      p.draw(composite),
    )
    if (cfg.fxaa) {
      f.pass({ target: out, clear: [0, 0, 0, 1], ...span('fxaa') }, (p) => p.draw(fxaa))
    }
    const dpr =
      typeof (out as unknown as { dpr?: number }).dpr === 'number' &&
      (out as unknown as { dpr: number }).dpr > 0
        ? (out as unknown as { dpr: number }).dpr
        : 1
    bodyScreen = computeBodyScreen(st, size[0] / dpr, size[1] / dpr)
  }

  function setEarthImages(img: EarthImages) {
    const d = texture(gpu, {
      kind: '2d',
      size: [img.day.width, img.day.height],
      format: 'rgba8unorm-srgb',
      usage: ['texture_binding', 'copy_dst'],
      mipLevelCount: mips(img.day.width, img.day.height),
      label: 'earth-day',
    })
    upload(d, img.day.rgba, img.day.width, img.day.height, 4, img.day.mips)
    const o = texture(gpu, {
      kind: '2d',
      size: [img.ocean.width, img.ocean.height],
      format: 'r8unorm',
      usage: ['texture_binding', 'copy_dst'],
      mipLevelCount: mips(img.ocean.width, img.ocean.height),
      label: 'earth-ocean',
    })
    upload(o, img.ocean.r, img.ocean.width, img.ocean.height, 1, img.ocean.mips)
    earthFx.set({ day: d, ocean: o })
    // Planets (Earth in the lunar sky) and the map sample the same textures.
    planetsFx.set({ dayTex: d, oceanTex: o })
    mapFx.set({ dayTex: d, oceanTex: o })
    dayTex.destroy()
    oceanTex.destroy()
    dayTex = d
    oceanTex = o
  }

  function setEarthClouds(im: { width: number; height: number; r: Uint8Array; mips?: MipLevel[] }) {
    const c = texture(gpu, {
      kind: '2d',
      size: [im.width, im.height],
      format: 'r8unorm',
      usage: ['texture_binding', 'copy_dst'],
      mipLevelCount: mips(im.width, im.height),
      label: 'earth-clouds',
    })
    upload(c, im.r, im.width, im.height, 1, im.mips)
    earthFx.set({ clouds: c })
    planetsFx.set({ cloudsTex: c })
    mapFx.set({ cloudsTex: c })
    cloudsTex.destroy()
    cloudsTex = c
  }

  // Equirect planet maps (RGBA8; greyscale maps use .r). Mipmapped on the CPU.
  function setPlanetImages(img: PlanetImages) {
    for (const k of Object.keys(img) as PlanetTexKey[]) {
      const im = img[k]
      if (!im) continue
      const tx = texture(gpu, {
        kind: '2d',
        size: [im.width, im.height],
        format: PLANET_TEX_SRGB[k] ? 'rgba8unorm-srgb' : 'rgba8unorm',
        usage: ['texture_binding', 'copy_dst'],
        mipLevelCount: mips(im.width, im.height),
        label: k,
      })
      upload(tx, im.rgba, im.width, im.height, 4, im.mips)
      planetsFx.set({ [k]: tx } as any)
      // The map only binds the body colour maps, not the height/moon ones.
      if (MAP_TEX_KEYS.has(k)) mapFx.set({ [k]: tx } as any)
      planetTex[k].destroy()
      planetTex[k] = tx
    }
  }

  // Sky map (NASA Deep Star Maps 2020): sRGB equirect, mipmapped on the CPU.
  // null binds the 1x1 black placeholder -> pure procedural starfield (Baja).
  function setSkyImage(im: SkyImage | null) {
    const old = skyTex
    const tx = texture(gpu, {
      kind: '2d',
      size: im ? [im.width, im.height] : [1, 1],
      format: 'rgba8unorm-srgb',
      usage: ['texture_binding', 'copy_dst'],
      ...(im ? { mipLevelCount: mips(im.width, im.height) } : {}),
      label: im ? 'sky-map' : 'sky-placeholder',
    })
    upload(
      tx,
      im ? im.rgba : new Uint8Array([0, 0, 0, 0]),
      im ? im.width : 1,
      im ? im.height : 1,
      4,
      im?.mips,
    )
    skyTex = tx
    sunFx.set({ skyTex: tx })
    pulsarFx.set({ skyTex: tx })
    earthFx.set({ skyTex: tx })
    planetsFx.set({ skyTex: tx })
    mapFx.set({ skyTex: tx })
    ftlBg.set({ skyTex: tx })
    old.destroy()
  }

  function resize(next: readonly [number, number]) {
    if (next[0] === size[0] && next[1] === size[1]) return
    size = [next[0], next[1]]
    const old = tg
    tg = makeTargets()
    bind()
    destroyTargets(old)
  }

  // Pipeline compiles, grouped by what needs them. `prewarm(out)` waits for all of them (bake, the
  // debug page). `prewarm(out, first)` waits only for the passes every frame uses plus the scenes in
  // `first` (the view the page opens on), then compiles the rest in the background: the home map's
  // first frame does not wait for the Sun's or the planets' shaders.
  const compileScene: Record<
    'sol' | 'pulsar' | 'tierra' | 'planets' | 'map' | 'ftl',
    () => Promise<unknown>[]
  > = {
    sol: () => [
      sunFx.compile(tg.scene),
      sunSim.compile(),
      sunParticles.compile(tg.scene),
      sunLoops.compile(tg.scene),
    ],
    pulsar: () => [pulsarFx.compile(tg.scene), pulsarLines.compile(tg.scene)],
    tierra: () => [earthFx.compile(tg.scene)],
    planets: () => [planetsFx.compile(tg.scene)],
    map: () => [mapFx.compile(tg.scene)],
    ftl: () => [
      ftlSim.compile(),
      ftlStars.compile(tg.scene),
      ftlBg.compile(tg.scene),
      ftlBlurH.compile(tg.blurA),
      ftlBlurV.compile(tg.blurB),
    ],
  }
  const groupOf = (id: SceneId): keyof typeof compileScene =>
    PLANET_BODY[id] !== undefined ? 'planets' : (id as keyof typeof compileScene)
  let background: Promise<unknown> = Promise.resolve()

  async function prewarm(out: Target, first?: readonly SceneId[]) {
    const core = [
      haze.compile(tg.hazed),
      downs[0]!.compile(tg.down[0]!),
      ups[0]!.compile(tg.up[0]!),
      blend.compile(tg.scene),
      composite.compile(out),
      fxaa.compile(out),
    ]
    const groups = Object.keys(compileScene) as (keyof typeof compileScene)[]
    const now = first ? [...new Set(first.map(groupOf))] : groups
    await Promise.all([...core, ...now.flatMap((g) => compileScene[g]())])
    const later = groups.filter((g) => !now.includes(g))
    if (later.length) {
      background = Promise.all(later.flatMap((g) => compileScene[g]())).catch((e) =>
        console.error('[renderer] background compile', e),
      )
    }
  }

  // Live settings: counts, steps and gains are read per frame; only a change of
  // the bloom pyramid depth needs new targets.
  function setConfig(next: RenderConfig) {
    const halfChanged = next.ftlBlurHalf !== cfg.ftlBlurHalf
    cfg = next
    if (next.bloomMips !== levels || halfChanged) {
      if (next.bloomMips !== levels) levels = next.bloomMips
      const old = tg
      tg = makeTargets()
      bind()
      destroyTargets(old)
    }
  }

  const triggerEruption = () => {
    const rnd = mulberry32(555000 + manualCount * 7919)
    manualCount++
    const y = (rnd() * 2 - 1) * 0.7
    const zx = Math.sqrt(Math.max(0.2, 1 - y * y - 0.2))
    manualEruption = {
      start: lastTime + 0.05,
      worldDir: norm([rnd() < 0.5 ? -zx : zx, y, (rnd() - 0.5) * 0.9]),
      eject: rnd() < 0.65,
      seed: rnd(),
    }
    flareEvent = -2 // force flare-loop placement next frame
  }
  return {
    render,
    resize,
    prewarm,
    /** Resolves when the pipelines `prewarm(out, first)` left for later are compiled. */
    prewarmed: () => background,
    setEarthImages,
    setEarthClouds,
    setPlanetImages,
    setSkyImage,
    setConfig,
    triggerEruption,
    get size() {
      return size
    },
    get config() {
      return cfg
    },
    // Screen geometry of the framed body in CSS pixels relative to the canvas
    // (updated every frame; null during FTL travel / transitions / no body).
    getBodyScreen: (): BodyScreen | null => (bodyScreen ? { ...bodyScreen } : null),
  }
}

export type Renderer = ReturnType<typeof createRenderer>

// Packing helpers live in texpack.ts (shared with the decode worker); re-exported for bake / main.
export { packEarth, packGrey }
