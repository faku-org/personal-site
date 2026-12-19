// System map layout: the Sun on the right and the stops in route order toward the left,
// each on its own orbit arc (Faku's concept). Pure geometry shared by the adapter
// (hit-testing, DOM labels, halo) and the renderer (uniform buffer for map.wgsl).
//
// The order here is the route's body order; indexes match the array passed to the shader.

import type { BodyId } from './api/contract'

export const MAP_BODIES: readonly BodyId[] = [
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

export interface MapBody {
  id: BodyId
  /** CSS pixels relative to the canvas box. */
  x: number
  y: number
  r: number
  /** 0 none, 1 solar orbit arc, 2 orbit around Earth (Luna). */
  orbit: 0 | 1 | 2
}

export interface MapLayout {
  bodies: MapBody[]
  /** Squash of the apparent orbit ellipses (minor / major axis). */
  orbitK: number
  w: number
  h: number
}

/** Layout for the current canvas size. Landscape: one gentle wave Sun -> Pulsar. Portrait: diagonal. */
export function layoutMap(w: number, h: number): MapLayout {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  const aspect = W / H
  const bodies: MapBody[] = []
  if (aspect >= 0.95) {
    const B = Math.min(H * 0.92, W * 0.56)
    const at = (id: BodyId, fx: number, fy: number, rr: number, orbit: 0 | 1 | 2): MapBody => ({
      id,
      x: fx * W,
      y: fy * H,
      r: rr * B,
      orbit,
    })
    bodies.push(
      at('sol', 0.85, 0.36, 0.085, 0),
      at('tierra', 0.68, 0.385, 0.042, 1),
      at('luna', 0.635, 0.26, 0.016, 2),
      at('marte', 0.56, 0.35, 0.034, 1),
      at('jupiter', 0.43, 0.39, 0.068, 1),
      at('saturno', 0.3, 0.355, 0.058, 1),
      at('neptuno', 0.19, 0.385, 0.042, 1),
      at('salto', 0.115, 0.35, 0.018, 1),
      at('pulsar', 0.055, 0.37, 0.028, 0),
    )
    return { bodies, orbitK: 0.34, w: W, h: H }
  }
  const B = Math.min(W, H * 0.55)
  const at = (id: BodyId, fx: number, fy: number, rr: number, orbit: 0 | 1 | 2): MapBody => ({
    id,
    x: fx * W,
    y: fy * H,
    r: rr * B,
    orbit,
  })
  bodies.push(
    at('sol', 0.76, 0.17, 0.085, 0),
    at('tierra', 0.6, 0.27, 0.046, 1),
    at('luna', 0.42, 0.215, 0.017, 2),
    at('marte', 0.76, 0.36, 0.038, 1),
    at('jupiter', 0.35, 0.45, 0.075, 1),
    at('saturno', 0.66, 0.56, 0.062, 1),
    at('neptuno', 0.3, 0.66, 0.046, 1),
    at('salto', 0.58, 0.75, 0.019, 1),
    at('pulsar', 0.2, 0.81, 0.028, 0),
  )
  return { bodies, orbitK: 0.5, w: W, h: H }
}

/** Pack a layout into the shader buffer: per body two vec4f (x, y, r, idIndex) and (orbit, k, 0, 0). */
export function mapUniform(layout: MapLayout): Float32Array<ArrayBuffer> {
  const data = new Float32Array(MAP_BODIES.length * 8)
  for (let i = 0; i < MAP_BODIES.length; i++) {
    const b = layout.bodies[i]!
    const o = i * 8
    // Isotropic NDC: x in [-aspect, aspect], y in [-1, 1] (y up).
    data[o] = (b.x - layout.w * 0.5) / (layout.h * 0.5)
    data[o + 1] = (layout.h * 0.5 - b.y) / (layout.h * 0.5)
    data[o + 2] = b.r / (layout.h * 0.5)
    data[o + 3] = i
    data[o + 4] = b.orbit
    data[o + 5] = layout.orbitK
    data[o + 6] = 0
    data[o + 7] = 0
  }
  return data
}

export function mapIndexOf(body: BodyId): number {
  const i = MAP_BODIES.indexOf(body)
  return i < 0 ? 0 : i
}
