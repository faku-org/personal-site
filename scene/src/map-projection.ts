// System map projection: camera limits, perspective view and world-to-screen projection.
import {
  MAP_DIST_MAX_FACTOR,
  MAP_DIST_MIN,
  MAP_FOV_Y,
  MAP_PITCH_MAX,
  MAP_PITCH_MIN,
  MAP_WORLD,
} from './map-world'
import { displayRadius } from './map-screen'
import type {
  MapBody,
  MapCamera,
  MapPrincipal,
  MapProjectedBody,
  MapView,
  ProjectedMap,
  ProjectedPoint,
} from './map-types'

const MAP_TARGET_MAX = 3200

export function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

export function clampTarget(x: number, z: number): [number, number, number] {
  const r = Math.hypot(x, z)
  if (r > MAP_TARGET_MAX) {
    const k = MAP_TARGET_MAX / r
    return [x * k, 0, z * k]
  }
  return [x, 0, z]
}

/** Clamp a map camera to the section 2 limits for an overview distance. */
export function clampMapCamera(cam: MapCamera, overviewDist: number): MapCamera {
  const maxDist = MAP_DIST_MAX_FACTOR * Math.max(overviewDist, MAP_DIST_MIN / MAP_DIST_MAX_FACTOR)
  const target = clampTarget(cam.target[0], cam.target[2])
  return {
    yaw: cam.yaw,
    pitch: clamp(cam.pitch, MAP_PITCH_MIN, MAP_PITCH_MAX),
    dist: clamp(cam.dist, MAP_DIST_MIN, maxDist),
    target,
  }
}

/** Focal length in CSS px: vertical fov 38 deg, and at least 38 deg horizontal in portrait. */
export function mapFocal(w: number, h: number): number {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  return (Math.min(W, H) * 0.5) / Math.tan(MAP_FOV_Y * 0.5)
}

export function mapView(cam: MapCamera, w: number, h: number, pc?: MapPrincipal): MapView {
  const cy = Math.cos(cam.yaw)
  const sy = Math.sin(cam.yaw)
  const cp = Math.cos(cam.pitch)
  const sp = Math.sin(cam.pitch)
  const dir: [number, number, number] = [cp * sy, sp, cp * cy]
  const pos: [number, number, number] = [
    cam.target[0] + cam.dist * dir[0],
    cam.target[1] + cam.dist * dir[1],
    cam.target[2] + cam.dist * dir[2],
  ]
  const fwd: [number, number, number] = [-dir[0], -dir[1], -dir[2]]
  // right = normalize(cross(fwd, [0, 1, 0]))
  let rx = -fwd[2]
  let ry = 0
  let rz = fwd[0]
  const rl = Math.hypot(rx, ry, rz)
  if (rl > 1e-9) {
    rx /= rl
    ry /= rl
    rz /= rl
  } else {
    rx = 1
    ry = 0
    rz = 0
  }
  const right: [number, number, number] = [rx, ry, rz]
  // up = cross(right, fwd)
  const up: [number, number, number] = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ]
  return {
    pos,
    right,
    up,
    fwd,
    dist: cam.dist,
    focal: mapFocal(w, h),
    cx: pc ? pc[0] : w * 0.5,
    cy: pc ? pc[1] : h * 0.5,
  }
}

export function projectWithView(
  view: MapView,
  p: readonly [number, number, number],
): ProjectedPoint {
  const vx = p[0] - view.pos[0]
  const vy = p[1] - view.pos[1]
  const vz = p[2] - view.pos[2]
  const xv = vx * view.right[0] + vy * view.right[1] + vz * view.right[2]
  const yv = vx * view.up[0] + vy * view.up[1] + vz * view.up[2]
  const zv = vx * view.fwd[0] + vy * view.fwd[1] + vz * view.fwd[2]
  const z = Math.max(zv, 1e-6)
  return {
    x: view.cx + (xv * view.focal) / z,
    y: view.cy - (yv * view.focal) / z,
    zv,
  }
}

/** Project one world point through the map camera (CSS px, canvas-relative, y down). */
export function projectMapPoint(
  cam: MapCamera,
  w: number,
  h: number,
  p: readonly [number, number, number],
  pc?: MapPrincipal,
): ProjectedPoint {
  return projectWithView(mapView(cam, w, h, pc), p)
}

// Bodies between the camera and what it looks at fade out instead of filling the screen
// (the pull-back starts next to the Sun with Earth or Mars a few units from the lens).
const NEAR_FADE_FROM = 0.3
const NEAR_FADE_TO = 0.6
function nearFade(zv: number, dist: number): number {
  const a = NEAR_FADE_FROM * dist
  const b = NEAR_FADE_TO * dist
  const t = clamp((zv - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function buildOrbitBuffer(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(MAP_WORLD.length * 8)
  for (let i = 0; i < MAP_WORLD.length; i++) {
    const b = MAP_WORLD[i]!
    const o = i * 8
    out[o] = b.center[0]
    out[o + 1] = b.center[1]
    out[o + 2] = b.center[2]
    out[o + 3] = b.orbitDist
    out[o + 4] = b.orbit
    out[o + 5] = b.phase
    out[o + 6] = 0
    out[o + 7] = 0
  }
  return out
}

const ORBITS = buildOrbitBuffer()

/** Project the world through the map camera into canvas CSS px. */
export function projectMap(cam: MapCamera, w: number, h: number, pc?: MapPrincipal): ProjectedMap {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  const view = mapView(cam, W, H, pc)
  const bodies: MapProjectedBody[] = []
  const layoutBodies: MapBody[] = []
  for (const b of MAP_WORLD) {
    const p = projectWithView(view, b.pos)
    const fade = nearFade(p.zv, cam.dist) * (p.zv > b.radius * 1.2 + 0.05 ? 1 : 0)
    const visible = fade > 0.5
    // Silhouette radius of the sphere (the tangent cone), exact at any distance: R f / sqrt(zv^2 - R^2).
    const rPx =
      p.zv > b.radius ? (b.radius * view.focal) / Math.sqrt(p.zv * p.zv - b.radius * b.radius) : 0
    const r = displayRadius(b.id, rPx)
    bodies.push({
      id: b.id,
      x: p.x,
      y: p.y,
      r,
      depth: p.zv,
      visible,
      fade,
      world: [b.pos[0], b.pos[1], b.pos[2]],
      radius: b.radius,
    })
    layoutBodies.push({
      id: b.id,
      x: p.x,
      y: p.y,
      r,
      orbit: b.orbit,
      rx: 0,
      ry: 0,
      visible,
    })
  }
  return {
    layout: { bodies: layoutBodies, orbitK: 0, w: W, h: H, panMin: 0 },
    bodies,
    orbits: ORBITS,
    cam: {
      pos: view.pos,
      rowX: view.right,
      rowY: view.up,
      rowZ: view.fwd,
      dist: cam.dist,
      focal: view.focal,
      cx: view.cx,
      cy: view.cy,
      aspect: W / Math.max(H, 1),
      time: 0,
    },
  }
}
