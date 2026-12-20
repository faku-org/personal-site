// Per-scene look (exposure, bloom, veil, tint) and planet scene constants.
import type { SceneId } from './renderer-types'
import { norm, type V3 } from './renderer-math'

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

// Per-scene look: exposure (linear), bloom mix (energy-conserving), lens.
export interface Look {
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
    veil: 0.14,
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

// --- Planet scenes: slow orbiting camera, fixed sun direction in world space ---
export const PLANET_SPIN: Record<number, number> = { 0: 0.01, 1: 0.02, 2: 0.05, 3: 0.045, 4: 0.04 }
export const PLANET_TILT: Record<number, number> = { 0: 0.12, 1: 0.44, 2: 0.05, 3: -0.45, 4: 0.49 }
// Initial spin phase (rad): puts Jupiter's Great Red Spot in view at the still time.
export const PLANET_SPIN0: Record<number, number> = { 2: 4.2 }
export const SUN_DIR: V3 = norm([0.75, 0.38, 0.42])

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * The look of a map frame: the map's, mixed toward the focused body's by `w` (exposure in log space,
 * like the scene crossfade). The renderer measures every tile's and the sky's radiance against it.
 */
export function mapLook(focus?: { id: string; w: number }): Look {
  const a = LOOK.map
  const b = focus ? LOOK[focus.id as SceneId] : undefined
  if (!b || focus!.w <= 0) return a
  const w = Math.min(focus!.w, 1)
  return {
    tonemap: lerp(a.tonemap, b.tonemap, w),
    exposure: Math.exp(lerp(Math.log(a.exposure), Math.log(b.exposure), w)),
    bloom: lerp(a.bloom, b.bloom, w),
    saturation: lerp(a.saturation, b.saturation, w),
    veil: lerp(a.veil, b.veil, w),
    burst: lerp(a.burst, b.burst, w),
    spike: lerp(a.spike, b.spike, w),
    tint: [
      lerp(a.tint[0], b.tint[0], w),
      lerp(a.tint[1], b.tint[1], w),
      lerp(a.tint[2], b.tint[2], w),
    ],
    veilR: lerp(a.veilR, b.veilR, w),
  }
}
