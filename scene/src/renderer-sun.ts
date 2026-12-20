// Sun model: magnetic loop pool, sunspots, eruption schedule and particle buffers.
import type * as V from 'vgpu'
import { BASE_ARC_PER_LOOP, BASE_CME, MAX_PARTICLE_SCALE } from './settings/schema'
import { FTL_STARS } from './renderer-const'
import { cross, mulberry32, norm, type V3 } from './renderer-math'
import type { Api } from './renderer-types'

export const SPIN_RATE = 0.012
const LOOPS = 46
const FLARE_LOOPS = 4 // the last loops are moved to each eruption site

export interface SunModel {
  loops: Float32Array<ArrayBuffer>
  loopBuf: V.StorageBuffer
  spotBuf: V.StorageBuffer
  particleBuf: V.StorageBuffer
  ftlBuf: V.StorageBuffer
  flareEvent: number
}

const MAX_PER_LOOP = Math.ceil(BASE_ARC_PER_LOOP * MAX_PARTICLE_SCALE)
const MAX_SUN_PARTICLES = LOOPS * MAX_PER_LOOP + Math.ceil(BASE_CME * MAX_PARTICLE_SCALE)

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

export function eruptAt(time: number): {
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

export function createSunModel(api: Api, gpu: V.Gpu): SunModel {
  const loops = new Float32Array(LOOPS * 16)
  const loopBuf = api.storage(gpu, loops.byteLength, 'read')
  const spotBuf = api.storage(gpu, SPOT_LIST.data.byteLength, 'read')
  spotBuf.write(SPOT_LIST.data)
  const particleBuf = api.storage(gpu, MAX_SUN_PARTICLES * 32, 'read-write')
  const ftlBuf = api.storage(gpu, FTL_STARS * 16, 'read-write')
  ftlBuf.write(makeFtlStars())
  const model: SunModel = { loops, loopBuf, spotBuf, particleBuf, ftlBuf, flareEvent: -2 }
  refreshLoops(model, 0)
  loopBuf.write(loops)
  return model
}

export function refreshLoops(model: SunModel, time: number) {
  let changed = false
  for (let slot = 0; slot < LOOPS - FLARE_LOOPS; slot++) {
    const period = SLOT_PERIOD[slot]!
    const cycle = Math.floor((time - SLOT_ANCHOR[slot]!) / period)
    if (cycle !== slotCycle[slot]) {
      slotCycle[slot] = cycle
      loopSpec(slot, cycle, SLOT_ANCHOR[slot]! + cycle * period, model.loops)
      changed = true
    }
  }
  if (changed) model.loopBuf.write(model.loops)
  return changed
}

/**
 * Arm the flare loops at the next eruption site a few seconds ahead so
 * the eruption is visibly caused by a mature loop rooted there.
 */
export function armFlare(model: SunModel, time: number) {
  const armed = armedEruption(time)
  const armKey = armed ? armed.start : -1
  if (armKey === model.flareEvent) return
  model.flareEvent = armKey
  if (!armed) return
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
    model.loops.set([A[0], A[1], A[2], theta * 0.85], o)
    model.loops.set([B[0], B[1], B[2], period], o + 4)
    model.loops.set([rnd(), 0.016, 1.25, 1], o + 8)
    model.loops.set([armed.start - period * 0.5, period, 300, rnd()], o + 12)
  }
  model.loopBuf.write(model.loops)
}

export function triggerEruption(model: SunModel, lastTime: number) {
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
  model.flareEvent = -2 // force flare-loop placement next frame
}
