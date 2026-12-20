// System map ray picking and zoom/pan camera edits.
import { clamp, clampMapCamera, clampTarget, mapView } from './map-projection'
import { MAP_DIST_MAX_FACTOR, MAP_DIST_MIN } from './map-world'
import type { MapCamera, MapPrincipal } from './map-types'

/** Ray through a canvas CSS pixel (canvas-relative, y down). */
export function mapRay(
  cam: MapCamera,
  w: number,
  h: number,
  x: number,
  y: number,
  pc?: MapPrincipal,
): { origin: [number, number, number]; dir: [number, number, number] } {
  const view = mapView(cam, w, h, pc)
  const nx = (x - view.cx) / view.focal
  const ny = (view.cy - y) / view.focal
  const dx = view.fwd[0] + view.right[0] * nx + view.up[0] * ny
  const dy = view.fwd[1] + view.right[1] * nx + view.up[1] * ny
  const dz = view.fwd[2] + view.right[2] * nx + view.up[2] * ny
  const len = Math.hypot(dx, dy, dz) || 1
  return { origin: view.pos, dir: [dx / len, dy / len, dz / len] }
}

/** Intersect the cursor ray with the ecliptic plane y = 0 (null when it misses). */
export function mapEclipticHit(
  cam: MapCamera,
  w: number,
  h: number,
  x: number,
  y: number,
  pc?: MapPrincipal,
): [number, number, number] | null {
  const { origin, dir } = mapRay(cam, w, h, x, y, pc)
  if (Math.abs(dir[1]) < 1e-9) return null
  const t = -origin[1] / dir[1]
  if (t <= 0) return null
  return [origin[0] + dir[0] * t, 0, origin[2] + dir[2] * t]
}

/** Zoom toward a screen point (canvas CSS px): keeps its ecliptic hit fixed on screen. */
export function zoomMapCamera(
  cam: MapCamera,
  factor: number,
  w: number,
  h: number,
  cursor: readonly [number, number] | null,
  overviewDist: number,
  pc?: MapPrincipal,
): MapCamera {
  const cur = clampMapCamera(cam, overviewDist)
  if (!Number.isFinite(factor) || factor <= 0) return cur
  const maxDist = MAP_DIST_MAX_FACTOR * Math.max(overviewDist, MAP_DIST_MIN / MAP_DIST_MAX_FACTOR)
  const nextDist = clamp(cur.dist * factor, MAP_DIST_MIN, maxDist)
  if (Math.abs(nextDist - cur.dist) < 1e-9) return cur
  const k = nextDist / cur.dist
  const H = cursor
    ? (mapEclipticHit(cur, w, h, cursor[0], cursor[1], pc) ?? cur.target)
    : cur.target
  const target: [number, number, number] = [
    H[0] + (cur.target[0] - H[0]) * k,
    0,
    H[2] + (cur.target[2] - H[2]) * k,
  ]
  return clampMapCamera({ yaw: cur.yaw, pitch: cur.pitch, dist: nextDist, target }, overviewDist)
}

/** Grab-pan: move the target so the cursor ray's plane hit follows from -> to. */
export function panMapCamera(
  cam: MapCamera,
  w: number,
  h: number,
  from: readonly [number, number],
  to: readonly [number, number],
  pc?: MapPrincipal,
): MapCamera {
  const H0 = mapEclipticHit(cam, w, h, from[0], from[1], pc)
  const H1 = mapEclipticHit(cam, w, h, to[0], to[1], pc)
  if (!H0 || !H1) return cam
  const target = clampTarget(cam.target[0] + H0[0] - H1[0], cam.target[2] + H0[2] - H1[2])
  return { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, target }
}
