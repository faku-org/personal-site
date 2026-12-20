// System map overview camera: fits every body and its label in the safe area at the best angle.
import type { MapCamera, MapView, MapWorldBody } from './map-types'
import { MAP_WORLD } from './map-world'
import { mapView, projectWithView } from './map-projection'
import { mapEclipticHit } from './map-ray'
import { displayRadius, mapRingClearance } from './map-screen'

const DEG = Math.PI / 180

// Label extent used when fitting the overview (matches MapLabels' approximate layout).
const LABEL_HALF_W = 32
const LABEL_H = 32

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

// Over the canvas on a wide screen the route column stands bottom-left (space.css); the overview keeps
// the bodies and their labels out of it. On a phone the route is a strip along the bottom, inside the
// bottom margin.
const PHONE_MAX_W = 760
const ROUTE_COL_W = 336
const ROUTE_COL_H = 380

function bodyExtent(view: MapView, b: MapWorldBody): Box | null {
  const p = projectWithView(view, b.pos)
  if (!(p.zv > b.radius * 1.2 + 0.05)) return null
  const r = displayRadius(b.id, (b.radius * view.focal) / p.zv)
  const gap = r + mapRingClearance(r) + 4
  const labelTop = b.id === 'luna' ? p.y - gap - LABEL_H : p.y + gap
  const labelBottom = b.id === 'luna' ? p.y - gap : p.y + gap + LABEL_H
  return {
    left: Math.min(p.x - r, p.x - LABEL_HALF_W),
    right: Math.max(p.x + r, p.x + LABEL_HALF_W),
    top: Math.min(p.y - r, labelTop),
    bottom: Math.max(p.y + r, labelBottom),
  }
}

function insideBox(inner: Box, outer: Box): boolean {
  return (
    inner.left >= outer.left &&
    inner.right <= outer.right &&
    inner.top >= outer.top &&
    inner.bottom <= outer.bottom
  )
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

/** Extent of every body (disc + ring clearance + label) on screen, and whether they all sit in the safe area. */
function overviewFit(cam: MapCamera, w: number, h: number): { ok: boolean; box: Box } {
  const view = mapView(cam, w, h)
  const safe: Box = { left: 0.06 * w, right: 0.94 * w, top: 0.14 * h, bottom: 0.88 * h }
  const route: Box | null =
    w > PHONE_MAX_W ? { left: 0, right: ROUTE_COL_W, top: h - ROUTE_COL_H, bottom: h } : null
  const box: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  let ok = true
  for (const b of MAP_WORLD) {
    const ext = bodyExtent(view, b)
    if (!ext) return { ok: false, box }
    box.left = Math.min(box.left, ext.left)
    box.right = Math.max(box.right, ext.right)
    box.top = Math.min(box.top, ext.top)
    box.bottom = Math.max(box.bottom, ext.bottom)
    if (!insideBox(ext, safe)) ok = false
    if (route && boxesOverlap(ext, route)) ok = false
  }
  return { ok, box }
}

/** Smallest dist at which the overview fits, looking at `target` from the given angles. */
function overviewDist(
  yaw: number,
  pitch: number,
  target: [number, number, number],
  w: number,
  h: number,
): number {
  let lo = 10
  let hi = 60000
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) * 0.5
    if (overviewFit({ yaw, pitch, dist: mid, target }, w, h).ok) hi = mid
    else lo = mid
  }
  return hi
}

/**
 * The camera for one orientation: fit by binary search on dist, then slide the target so the bodies'
 * screen extent is centred in the safe area (the ground box's centre is not the picture's centre under
 * perspective), and fit again.
 */
function overviewFor(yaw: number, pitch: number, w: number, h: number): MapCamera {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const b of MAP_WORLD) {
    minX = Math.min(minX, b.pos[0])
    maxX = Math.max(maxX, b.pos[0])
    minZ = Math.min(minZ, b.pos[2])
    maxZ = Math.max(maxZ, b.pos[2])
  }
  let target: [number, number, number] = [(minX + maxX) * 0.5, 0, (minZ + maxZ) * 0.5]
  let dist = overviewDist(yaw, pitch, target, w, h)
  for (let round = 0; round < 3; round++) {
    const cam = { yaw, pitch, dist, target }
    const { box } = overviewFit(cam, w, h)
    const dx = w * 0.5 - (box.left + box.right) * 0.5
    const dy = h * 0.5 + (0.14 - 0.12) * h * 0.5 - (box.top + box.bottom) * 0.5
    const hit = mapEclipticHit(cam, w, h, w * 0.5 - dx, h * 0.5 - dy)
    if (!hit) break
    target = hit
    dist = overviewDist(yaw, pitch, target, w, h)
  }
  return { yaw, pitch, dist, target }
}

// Pitches tried (deg): low enough to read as a plane seen at an angle, not a map pinned flat.
const OVERVIEW_PITCHES = { landscape: [30, 36], portrait: [36, 42, 48] }
const overviewCache = new Map<string, MapCamera>()

/**
 * Default view for a canvas size: every body and its label in the safe area, as large as it gets. The
 * orientation is the best of a few (Sun at the bottom right on a landscape screen, at the bottom on a
 * portrait one, the far probe at the opposite corner), so the inner planets get the most room.
 */
export function overviewCamera(w: number, h: number): MapCamera {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  const key = `${Math.round(W)}x${Math.round(H)}`
  const hit = overviewCache.get(key)
  if (hit) return { ...hit, target: [...hit.target] }
  const portrait = W / H < 0.95
  const lo = portrait ? 30 : -60
  const hi = portrait ? 150 : 60
  let best: MapCamera | null = null
  for (let yawDeg = lo; yawDeg <= hi; yawDeg += 6) {
    for (const pitchDeg of OVERVIEW_PITCHES[portrait ? 'portrait' : 'landscape']) {
      const cam = overviewFor(yawDeg * DEG, pitchDeg * DEG, W, H)
      if (!best || cam.dist < best.dist) best = cam
    }
  }
  if (overviewCache.size > 48) overviewCache.clear()
  overviewCache.set(key, best!)
  return { ...best!, target: [...best!.target] }
}
