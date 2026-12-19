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

/** Floats per body in the shader buffer: (x, y, r, index) and (orbit, rx, ry, 0; the Sun: pan). */
export const MAP_STRIDE = 8

export interface MapBody {
  id: BodyId
  /** CSS pixels relative to the canvas box. */
  x: number
  y: number
  r: number
  /** 0 none, 1 solar orbit arc, 2 orbit around Earth (Luna). */
  orbit: 0 | 1 | 2
  /** Orbit ellipse semi-axes in CSS px (0 without an orbit). The body always lies on it. */
  rx: number
  ry: number
}

export interface MapLayout {
  /** Positions in world CSS px: the world's top-left is the canvas's top-left at pan 0. */
  bodies: MapBody[]
  /** Squash of the apparent orbit ellipses (minor / major axis). */
  orbitK: number
  w: number
  h: number
  /** Lowest vertical pan (CSS px, <= 0): a world taller than the canvas scrolls by dragging. */
  panMin: number
}

type Spec = readonly [id: BodyId, fx: number, fy: number, orbit: 0 | 1 | 2]

interface SunSpec {
  /** Centre as a fraction of the canvas; may sit past the edge (only its limb shows). */
  fx: number
  fy: number
  /** Radius: fraction of the height (landscape) or the width (portrait). */
  r: number
  /** Jupiter's radius, same unit: the planets' scale, independent of the Sun's. */
  jupiter: number
}

// Planet sizes follow the real system where it can be shown: Saturn is 0.83 Jupiter, as it is. Bodies
// that would be a few pixels at that scale are compressed toward Jupiter as (R / R_jupiter)^0.4
// (Neptune 0.66, Earth 0.38, Mars 0.30, Luna 0.23 of Jupiter), never under MIN_R, so they stay
// readable and tappable. Salto and the pulsar are symbols, sized in Jupiters too. The Sun is the one
// compressed giant: about 5.3 Jupiters instead of the real 9.96, so it leads the composition
// without swallowing a third of the screen (Faku, batch 5: "el sol se ve gigante").
const PLANET_SCALE: Partial<Record<BodyId, number>> = {
  jupiter: 1,
  saturno: 0.83,
  neptuno: 0.659,
  tierra: 0.383,
  marte: 0.298,
  luna: 0.228,
}
const SYMBOL_SCALE: Partial<Record<BodyId, number>> = { salto: 0.47, pulsar: 0.75 }
const MIN_R = 5

// Landscape: the Sun sits at the right edge (its right limb just past it), clearly the largest body;
// the stops follow in a gentle wave toward the left, a little above centre so the
// route index at the lower left keeps clear sky. The wave is the orbit phase: every stop sits on the
// far half of its orbit, above the Sun's centre (map.wgsl lights it from there), so each shows a
// gibbous day side with its terminator toward the left; how far above sets how much is lit. Luna is
// placed from Earth (below), not here.
const WIDE_SUN: SunSpec = { fx: 0.935, fy: 0.45, r: 0.18, jupiter: 0.0341 }
const WIDE_K = 0.3
// Spaced so Saturn's ring keeps clear sky to Neptune and Jupiter (batch 5); the smaller Sun leaves
// room for Earth further right.
const WIDE: readonly Spec[] = [
  ['tierra', 0.715, 0.37, 1],
  ['marte', 0.605, 0.325, 1],
  ['jupiter', 0.49, 0.38, 1],
  ['saturno', 0.355, 0.31, 1],
  ['neptuno', 0.225, 0.37, 1],
  ['salto', 0.135, 0.32, 1],
  ['pulsar', 0.055, 0.36, 0],
]
// Landscape sizes are fractions of the height up to a 1.55 aspect; on squarer screens the width
// limits them, so bodies keep their spacing (positions follow the width) instead of crowding.
const WIDE_ASPECT = 1.55

// Portrait: a world taller than the screen (TALL_WORLD x the canvas height) that the visitor drags,
// so the stops get room and size instead of being packed into one phone screen. The Sun's disc
// arcs in from the top right and the stops zigzag down; the last one ends above the route strip at
// the bottom of the scroll. The view looks steeply down on the system (about 53 degrees): the stops
// are on the near halves of their orbits, so they show lit phases turned up toward the Sun and their
// poles tip toward the viewer. fy is a fraction of the world height.
const TALL_WORLD = 1.65
const TALL_SUN: SunSpec = { fx: 0.9, fy: 0.085, r: 0.4, jupiter: 0.0954 }
const TALL_K = 0.8
const TALL: readonly Spec[] = [
  ['tierra', 0.3, 0.23, 1],
  ['marte', 0.74, 0.34, 1],
  ['jupiter', 0.3, 0.44, 1],
  ['saturno', 0.68, 0.595, 1],
  ['neptuno', 0.28, 0.7, 1],
  ['salto', 0.66, 0.775, 1],
  ['pulsar', 0.26, 0.845, 0],
]

/** Layout for the current canvas size. Landscape: one gentle wave Sun -> Pulsar. Portrait: zigzag. */
export function layoutMap(w: number, h: number): MapLayout {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  const wide = W / H >= 0.95
  const k = wide ? WIDE_K : TALL_K
  const specs = wide ? WIDE : TALL
  const sunSpec = wide ? WIDE_SUN : TALL_SUN
  // World height: the canvas in landscape, taller in portrait (dragged).
  const WH = wide ? H : H * TALL_WORLD
  const sx = sunSpec.fx * W
  const sy = sunSpec.fy * WH
  const unit = wide ? Math.min(H, W / WIDE_ASPECT) : W
  const rSun = sunSpec.r * unit
  const rJupiter = sunSpec.jupiter * unit
  const radius = (id: BodyId) => {
    const planet = PLANET_SCALE[id]
    return Math.max((planet ?? SYMBOL_SCALE[id] ?? 0.5) * rJupiter, MIN_R)
  }
  const placed = new Map<BodyId, MapBody>()
  placed.set('sol', { id: 'sol', x: sx, y: sy, r: rSun, orbit: 0, rx: 0, ry: 0 })
  for (const [id, fx, fy, orbit] of specs) {
    const x = fx * W
    const y = fy * WH
    let rx = 0
    let ry = 0
    if (orbit === 1) {
      // Axis-aligned ellipse around the Sun through the body: (dx/rx)^2 + (dy/(k rx))^2 = 1.
      const dx = x - sx
      const dy = (y - sy) / k
      rx = Math.sqrt(dx * dx + dy * dy)
      ry = k * rx
    }
    placed.set(id, { id, x, y, r: radius(id), orbit, rx, ry })
  }
  // Luna on a small ellipse around Earth in the same tilted plane (same squash), up and to the left
  // of it (on the orbit by construction). Its label sits above it (MapLabels), clear of Earth's.
  const earth = placed.get('tierra')!
  const lrx = earth.r * 3.4
  const lry = lrx * Math.max(k, 0.36)
  const th = wide ? 2.6 : 2.4
  placed.set('luna', {
    id: 'luna',
    x: earth.x + lrx * Math.cos(th),
    y: earth.y - lry * Math.sin(th),
    r: radius('luna'),
    orbit: 2,
    rx: lrx,
    ry: lry,
  })
  return {
    bodies: MAP_BODIES.map((id) => placed.get(id)!),
    orbitK: k,
    w: W,
    h: H,
    panMin: Math.min(0, H - WH),
  }
}

/** Pack a layout into the shader buffer (see MAP_STRIDE). Units: isotropic NDC, y up. */
export function mapUniform(
  layout: MapLayout,
  panY = 0,
  out: Float32Array<ArrayBuffer> = new Float32Array(MAP_BODIES.length * MAP_STRIDE),
): Float32Array<ArrayBuffer> {
  const s = 1 / (layout.h * 0.5)
  for (let i = 0; i < MAP_BODIES.length; i++) {
    const b = layout.bodies[i]!
    const o = i * MAP_STRIDE
    // Isotropic NDC: x in [-aspect, aspect], y in [-1, 1] (y up); the pan moves the world on screen.
    out[o] = (b.x - layout.w * 0.5) * s
    out[o + 1] = (layout.h * 0.5 - (b.y + panY)) * s
    out[o + 2] = b.r * s
    out[o + 3] = i
    out[o + 4] = b.orbit
    out[o + 5] = b.rx * s
    out[o + 6] = b.ry * s
    // The Sun's spare slot carries the pan (iso units, y up) for the starfield's parallax.
    out[o + 7] = i === 0 ? -panY * s : 0
  }
  return out
}

/**
 * Space around a body's disc that the selection / hover rings take (CSS px, same formula as map.wgsl:
 * pad = max(7 px, min(0.2 r, 18 px)), outer ring at 1.7 pad). Labels sit outside it.
 */
export function mapRingClearance(r: number): number {
  return Math.max(7, Math.min(r * 0.2, 18)) * 1.7
}

/** The body whose hit circle contains (x, y), CSS px relative to the canvas box; nearest edge wins. */
export function mapHit(
  layout: MapLayout,
  x: number,
  y: number,
  panY = 0,
  skip?: BodyId,
): MapBody | null {
  let best = Infinity
  let hit: MapBody | null = null
  for (const b of layout.bodies) {
    if (b.id === skip) continue
    const d = Math.hypot(x - b.x, y - (b.y + panY))
    // Small bodies get a finger-sized target; Saturn's rings count as part of it; the giant Sun
    // only a margin past its limb.
    const reach = b.id === 'sol' ? b.r + 16 : Math.max(b.r * (b.id === 'saturno' ? 1.9 : 1.18), 22)
    if (d <= reach && d - b.r < best) {
      best = d - b.r
      hit = b
    }
  }
  return hit
}

export function mapIndexOf(body: BodyId | null | undefined): number {
  if (!body) return -1
  return MAP_BODIES.indexOf(body)
}
