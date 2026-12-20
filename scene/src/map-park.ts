// The body view of the system map: the map camera parked next to the body. Pure math (no DOM, no
// vgpu). The old focus scenes framed a body with their own camera and a fixed Sun; this rebuilds the
// same on-screen size and the same lighting phase against the real Sun, so the view is one world with
// the map and the camera can move between them.
import type { BodyId } from './api/contract'
import { SCENE_OF } from './api/body-scene'
import {
  EARTH_SUN,
  clamp,
  computeView,
  sceneBaseFov,
  sceneDefaultOrbit,
  tanOf,
  type OrbitPose,
  type ViewInsets,
} from './camera'
import { mapFocal, mapWorldOf, overviewCamera, type MapCamera } from './map'
import { SUN_DIR } from './renderer-look'

const DEG = Math.PI / 180

/** The scenes let the camera orbit 80 degrees above or below the equator: so does the parked one. */
const PARK_PITCH_LIM = 80 * DEG
/** Pitch of the Sun / pulsar / probe view (they have no lighting phase to keep). */
const PARK_FLAT_PITCH = 10 * DEG
/** Camera distance of the probe's view, world units (it has no scene to inherit a size from). */
const SALTO_PARK_DIST = 12

function smoothstep(a: number, b: number, v: number) {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

const azimuth = (x: number, z: number) => Math.atan2(x, z)

/** Closeness of the body view: 1 parked next to the body, 0 once the camera is well clear of it. */
export function mapFocusWeight(camDist: number, parkDist: number): number {
  if (!(parkDist > 0)) return 0
  return 1 - smoothstep(1.5, 6, camDist / parkDist)
}

/**
 * Camera distance (world units) that draws `id` as big as its old scene did at orbit distance
 * `sceneDist` (body radii): the scene's pinhole, and `fit` (its zoom-out for the panel), solved against
 * the map's focal length, so the silhouette matches in any canvas shape.
 */
function parkDistance(id: BodyId, sceneDist: number, w: number, h: number, fit: number): number {
  const scene = SCENE_OF[id]
  const fov = sceneBaseFov(scene)
  if (fov <= 0) return SALTO_PARK_DIST
  const fScene = Math.max(h, 1) / 2 / (tanOf(fov) * fit)
  const k = mapFocal(w, h) / fScene
  const D = Math.sqrt(1 + k * k * Math.max(sceneDist * sceneDist - 1, 1e-6))
  return D * mapWorldOf(id).radius
}

function fitOf(id: BodyId, w: number, h: number, inset: ViewInsets): number {
  return computeView(SCENE_OF[id], w, h, inset).fit
}

/** Distance of the body view at its default framing: what the focus weight measures against. */
export function parkDist(id: BodyId, w: number, h: number, inset: ViewInsets): number {
  const scene = SCENE_OF[id]
  return parkDistance(id, sceneDefaultOrbit(scene, 0).dist, w, h, fitOf(id, w, h, inset))
}

/**
 * The map camera of the body view for an orbit pose of the old scene. `yaw0` is the yaw the Sun, the
 * pulsar and the probe are seen from (they have no lighting phase): the map's yaw when the view was
 * entered.
 */
export function parkCamera(
  id: BodyId,
  pose: OrbitPose,
  w: number,
  h: number,
  inset: ViewInsets,
  yaw0: number,
): MapCamera {
  const body = mapWorldOf(id)
  const P = body.pos
  const dist = parkDistance(id, pose.dist, w, h, fitOf(id, w, h, inset))
  let yaw: number
  let pitch: number
  if (id === 'sol' || id === 'pulsar' || id === 'salto') {
    yaw = yaw0 + pose.az
    pitch = PARK_FLAT_PITCH + pose.el
  } else {
    // The scene's view against its light, rebuilt against the real Sun at the body's place.
    const L = id === 'tierra' ? EARTH_SUN : SUN_DIR
    yaw = azimuth(-P[0], -P[2]) + (pose.az - azimuth(L[0], L[2]))
    pitch = pose.el
  }
  return {
    yaw,
    pitch: clamp(pitch, -PARK_PITCH_LIM, PARK_PITCH_LIM),
    dist,
    target: [P[0], P[1], P[2]],
  }
}

/** The parked camera at the scene's default framing at time `t` (no user orbit, no zoom). */
export function parkCameraDefault(
  id: BodyId,
  t: number,
  w: number,
  h: number,
  inset: ViewInsets,
  yaw0: number,
): MapCamera {
  return parkCamera(id, sceneDefaultOrbit(SCENE_OF[id], t), w, h, inset, yaw0)
}

/** Yaw the Sun, the pulsar and the probe are seen from when nothing set it: the overview's. */
export function parkYawDefault(w: number, h: number): number {
  return overviewCamera(w, h).yaw
}

/** The bridge never gets nearer than this fraction of the overview's distance (pairs a few units apart). */
const BRIDGE_MIN_FRAC = 0.04

/**
 * The camera a body-to-body move passes through: centred between the two bodies on the ecliptic, at
 * the overview orientation, far enough to show both (and never nearer than BRIDGE_MIN_FRAC).
 */
export function mapBridgeCamera(a: BodyId, b: BodyId, overview: MapCamera): MapCamera {
  const pa = mapWorldOf(a).pos
  const pb = mapWorldOf(b).pos
  const gap = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2])
  return {
    yaw: overview.yaw,
    pitch: overview.pitch,
    dist: Math.max(1.4 * gap, BRIDGE_MIN_FRAC * overview.dist),
    target: [(pa[0] + pb[0]) / 2, 0, (pa[2] + pb[2]) / 2],
  }
}
