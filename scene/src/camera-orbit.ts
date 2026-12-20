// Per-scene framing and camera bases built from an orbit pose.
import type { Camera, OrbitPose, V3 } from './camera-types'
import { EARTH, EARTH_DEFAULT_POSE, PLANET_BODY, PLANET_DIST, PULSAR, SUN } from './camera-scenes'

const norm = (v: number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1
  return [v[0]! / l, v[1]! / l, v[2]! / l]
}
const cross = (a: number[], b: number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
]

export function sceneBaseFov(id: string): number {
  if (id === 'sol') return SUN.fov
  if (id === 'pulsar') return PULSAR.fov
  if (id === 'tierra') return EARTH.fov
  if (PLANET_BODY[id] !== undefined) return 34
  return 0 // ftl uses fovDeg from RenderState
}

/** The slow idle drift (planets) or fixed default framing for each scene. */
export function sceneDefaultOrbit(id: string, t: number): OrbitPose {
  if (id === 'sol') return { az: 0, el: 0, dist: SUN.dist }
  if (id === 'pulsar') return { az: 0, el: 0, dist: PULSAR.dist }
  if (id === 'tierra') return { ...EARTH_DEFAULT_POSE }
  if (id === 'ftl') return { az: 0, el: 0, dist: 0 }
  const body = PLANET_BODY[id]
  if (body !== undefined) {
    return {
      az: 0.85 + t * 0.045,
      el: 0.16 + 0.05 * Math.sin(t * 0.02),
      dist: PLANET_DIST[body]!,
    }
  }
  return { az: 0, el: 0, dist: 4 }
}

export function approachKind(id: string): 'orbit' | 'sun' | null {
  if (id === 'sol') return 'sun'
  if (id === 'tierra' || PLANET_BODY[id] !== undefined) return 'orbit'
  return null
}

/** Unit direction from a body to the camera of an orbit pose (the body is at the origin). */
export function sphericalDir(az: number, el: number): V3 {
  const ce = Math.cos(el)
  return [Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce]
}

function basisLookingAtOrigin(az: number, el: number): Omit<Camera, 'pos'> {
  const dir = sphericalDir(az, el)
  const fwd: V3 = [-dir[0], -dir[1], -dir[2]]
  let r = cross(fwd, [0, 1, 0])
  if (Math.hypot(r[0], r[1], r[2]) < 1e-5) r = cross(fwd, [0, 0, 1])
  const right = norm(r)
  const up = cross(right, fwd)
  return { fwd, right, up }
}

export function lookAtCamera(pos: V3): Camera {
  const d = Math.hypot(pos[0], pos[1], pos[2]) || 1
  const dir: V3 = [pos[0] / d, pos[1] / d, pos[2] / d]
  const fwd: V3 = [-dir[0], -dir[1], -dir[2]]
  let r = cross(fwd, [0, 1, 0])
  if (Math.hypot(r[0], r[1], r[2]) < 1e-5) r = cross(fwd, [0, 0, 1])
  const right = norm(r)
  const up = cross(right, fwd)
  return { pos, fwd, right, up }
}

/** Orbit pose around the body at the origin, looking at its centre. `translate` false only rotates the view. */
export function orbitCamera(pose: OrbitPose, translate = true): Camera {
  const b = basisLookingAtOrigin(pose.az, pose.el)
  if (!translate) return { pos: [0, 0, 0], ...b }
  const dir = sphericalDir(pose.az, pose.el)
  return { pos: [dir[0] * pose.dist, dir[1] * pose.dist, dir[2] * pose.dist], ...b }
}
