// System map screen-space helpers: drawn radii, ring clearance, picking and the shader buffer.
import type { BodyId } from './api/contract'
import { MAP_BODIES, MAP_STRIDE } from './map-world'
import type { MapBody, MapLayout } from './map-types'

// Smallest drawn disc (CSS px): the system is mostly empty space, so a body far away stays a findable
// dot (map.wgsl adds a soft glow under it) and its label.
const MIN_PX: Partial<Record<BodyId, number>> = {
  sol: 10,
  jupiter: 5.5,
  saturno: 5.5,
  salto: 7,
}

export function displayRadius(id: BodyId, rPx: number): number {
  return Math.max(rPx, MIN_PX[id] ?? 4.5)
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
    out[o] = (b.x - layout.w * 0.5) * s
    out[o + 1] = (layout.h * 0.5 - (b.y + panY)) * s
    out[o + 2] = b.r * s
    out[o + 3] = i
    out[o + 4] = b.orbit
    out[o + 5] = b.rx * s
    out[o + 6] = b.ry * s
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
    if (b.id === skip || !b.visible) continue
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
