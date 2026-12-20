// Camera moves of the system map: the pull-back from a body, the move-in to one, and the deep-zoom
// entry. Pure math (no DOM, no vgpu); the adapter owns the clock and the state.
import type { BodyId } from './api/contract'
import { MAP_WORLD, mapFocal, mapView, mapWorldOf, projectMapPoint, type MapCamera } from './map'

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

function smoothstep(a: number, b: number, v: number) {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** A body's disc on the canvas (CSS px, canvas-relative, y down). */
export interface ScreenDisc {
  x: number
  y: number
  r: number
}

// The close end of a move (the body) looks at it from a little lower and to the side; the far end
// is the overview orientation. The move turns between the two, so the camera arcs as it pulls away.
export const FLY_YAW_OFFSET = 0.45
export const FLY_PITCH_OFFSET = -0.2

/** Orientation of the close end of a move whose far end has `yaw`, `pitch`. */
export function flyCloseOrientation(yaw: number, pitch: number): { yaw: number; pitch: number } {
  return { yaw: yaw + FLY_YAW_OFFSET, pitch: pitch + FLY_PITCH_OFFSET }
}

/**
 * The camera with a given orientation that shows `id` as `disc`: same apparent radius, same screen
 * position. Solves target (on y = 0) and distance from the body's depth and screen offset.
 */
export function mapFramingCamera(
  yaw: number,
  pitch: number,
  id: BodyId,
  disc: ScreenDisc,
  w: number,
  h: number,
): MapCamera {
  const body = mapWorldOf(id)
  const view = mapView({ yaw, pitch, dist: 1, target: [0, 0, 0] }, w, h)
  const focal = mapFocal(w, h)
  const zv = (body.radius * focal) / Math.max(disc.r, 1)
  const xv = ((disc.x - w * 0.5) * zv) / focal
  const yv = ((h * 0.5 - disc.y) * zv) / focal
  const [rx, , rz] = view.right
  const [ux, uy, uz] = view.up
  const by = yv - uy * body.pos[1]
  const det = rx * uz - rz * ux
  let dx = 0
  let dz = 0
  if (Math.abs(det) > 1e-3) {
    dx = (xv * uz - rz * by) / det
    dz = (rx * by - ux * xv) / det
  }
  const dist = zv - (dx * view.fwd[0] + body.pos[1] * view.fwd[1] + dz * view.fwd[2])
  return { yaw, pitch, dist: Math.max(dist, 0.5), target: [body.pos[0] - dx, 0, body.pos[2] - dz] }
}

// How far out the map settles around the body it leaves: its second-nearest neighbour sits about a
// third of a screen away. Bounded by fractions of the overview distance.
const NEIGHBOUR_K = 3
const VIEW_MIN_FRAC = 0.3
const VIEW_MAX_FRAC = 0.85

/** Distance that shows `id` with its neighbourhood (Luna only counts next to Earth). */
export function mapNeighbourhoodDist(id: BodyId, overviewDist: number): number {
  const body = mapWorldOf(id)
  const gaps: number[] = []
  for (const o of MAP_WORLD) {
    if (o.id === id || (o.id === 'luna' && id !== 'tierra')) continue
    gaps.push(Math.hypot(o.pos[0] - body.pos[0], o.pos[1] - body.pos[1], o.pos[2] - body.pos[2]))
  }
  gaps.sort((a, b) => a - b)
  const second = gaps[1] ?? gaps[0] ?? overviewDist
  return clamp(second * NEIGHBOUR_K, VIEW_MIN_FRAC * overviewDist, VIEW_MAX_FRAC * overviewDist)
}

/** The map view centred on a body (its place on the ecliptic) at the overview orientation. */
export function mapBodyView(id: BodyId, overview: MapCamera): MapCamera {
  const body = mapWorldOf(id)
  return {
    yaw: overview.yaw,
    pitch: overview.pitch,
    dist: mapNeighbourhoodDist(id, overview.dist),
    target: [body.pos[0], 0, body.pos[2]],
  }
}

/** A move from `from` to `to` that leaves `from` at log-distance speed `v0` (1/s) and stops at `to`. */
export interface FlyPlan {
  from: MapCamera
  to: MapCamera
  dur: number
  v0: number
}

const FLY_MIN_S = 1.1
const FLY_MAX_S = 3.2
const FLY_PER_LOG_S = 0.45

/** Seconds for a move: grows with how many e-folds the distance changes. */
export function flyDuration(from: MapCamera, to: MapCamera): number {
  const dl = Math.abs(Math.log(to.dist / from.dist))
  return clamp(FLY_MIN_S + dl * FLY_PER_LOG_S, FLY_MIN_S, FLY_MAX_S)
}

// The body of a move is drawn like its focus scene (view against the light and the spin axis) while
// the camera is within FOCUS_HOLD of the distance the scene frames it from, and like the map from
// FOCUS_RELEASE on; in between it turns smoothly from one to the other.
export const FOCUS_HOLD = 1.25
export const FOCUS_RELEASE = 3.2

/** 1 at the close end of a move (`distRatio` = camera distance / close distance), 0 once it is clear of it. */
export function flyFocusWeight(distRatio: number): number {
  return 1 - smoothstep(FOCUS_HOLD, FOCUS_RELEASE, distRatio)
}

/**
 * The camera `u` (0..1) of the way along a plan.
 * - Distance: a cubic Hermite on log-distance, so it grows exponentially (constant apparent speed),
 *   starts at the speed `v0` the user's scroll had and eases out to a stop (no spike in between).
 * - Target: follows the distance, not the clock (zoom-to-point), so the body holds its place on
 *   screen while the camera is close and only slides to its end place as the move opens up.
 * - Yaw / pitch: blended in the middle of the move, not at its ends.
 */
export function flyCameraAt(plan: FlyPlan, u: number): MapCamera {
  const t = clamp(u, 0, 1)
  const { from, to } = plan
  const l0 = Math.log(from.dist)
  const dl = Math.log(to.dist) - l0
  const speed = Math.min(Math.max(plan.v0, 0) * plan.dur, 2.8 * Math.abs(dl)) * Math.sign(dl)
  const h10 = t * (t * t - 2 * t + 1)
  const h01 = t * t * (3 - 2 * t)
  const dist = t >= 1 ? to.dist : Math.exp(l0 + h10 * speed + h01 * dl)
  const span = to.dist - from.dist
  const k = Math.abs(span) > 1e-6 ? clamp((dist - from.dist) / span, 0, 1) : h01
  const turn = smoothstep(0.05, 0.95, t)
  return {
    yaw: from.yaw + (to.yaw - from.yaw) * turn,
    pitch: from.pitch + (to.pitch - from.pitch) * turn,
    dist,
    target: [
      from.target[0] + (to.target[0] - from.target[0]) * k,
      0,
      from.target[2] + (to.target[2] - from.target[2]) * k,
    ],
  }
}

// Deep zoom: a body whose disc reaches this fraction of the canvas' short side becomes the stop.
// The pull-back ends with the body a few pixels wide and a move-in ends at a third of the screen,
// so browsing the map never gets near it.
export const ENTER_FRAC = 0.2

/**
 * The body a zoom-in enters: the largest visible body whose true apparent radius is at least
 * ENTER_FRAC of the short side and whose centre is on the canvas (`skip` is a body that is not
 * drawn). Zoom-to-cursor pins the ecliptic point under the cursor, so a body zoomed from its label
 * drifts away from the cursor as it grows: requiring the cursor inside the disc never fires.
 * Ties go to the body nearest the zoom anchor (cursor, pinch centroid, or the screen centre).
 */
export function mapZoomEnterBody(
  cam: MapCamera,
  w: number,
  h: number,
  anchor: readonly [number, number] | null,
  skip?: BodyId,
): BodyId | null {
  const [ax, ay] = anchor ?? [w * 0.5, h * 0.5]
  const focal = mapFocal(w, h)
  const need = ENTER_FRAC * Math.min(w, h)
  let best: BodyId | null = null
  let bestR = 0
  let bestD = Infinity
  for (const b of MAP_WORLD) {
    if (b.id === skip) continue
    const p = projectMapPoint(cam, w, h, b.pos)
    if (p.zv <= b.radius * 1.2 + 0.05) continue
    if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue
    const r = (b.radius * focal) / p.zv
    if (r < need) continue
    const d = Math.hypot(p.x - ax, p.y - ay)
    if (r > bestR * 1.25 || (r > bestR / 1.25 && d < bestD)) {
      best = b.id
      bestR = r
      bestD = d
    }
  }
  return best
}
