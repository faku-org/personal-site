// Orbital camera math shared by the renderer and the scene controller.
// Pure functions and constants: no DOM, no vgpu. Every body sits at the origin of its scene.

export type V3 = [number, number, number]

export interface OrbitPose {
  az: number // radians, unlimited (full turns)
  el: number // radians, clamped by the controller for user input
  dist: number // body radii
}

export interface Camera {
  pos: V3
  fwd: V3
  right: V3
  up: V3
}

export interface ViewProjection {
  /** Principal-point offset in NDC (the free area's centre). Full viewport stays covered. */
  lensX: number
  lensY: number
  /** Framing zoom-out (>= 1) so the body + margin fits inside the free area. */
  fit: number
}

export interface ViewInsets {
  left?: number
  right?: number
  bottom?: number
}

export const SUN = { fov: 40, dist: 5.0 }
export const PULSAR = { fov: 34, dist: 18 }
export const EARTH = { fov: 34 }
export const PLANET_BODY: Partial<Record<string, number>> = {
  luna: 0,
  marte: 1,
  jupiter: 2,
  saturno: 3,
  neptuno: 4,
}
export const PLANET_DIST: Record<number, number> = { 0: 3.9, 1: 4.1, 2: 5.3, 3: 7.2, 4: 4.3 }

const EARTH_POS: V3 = [0, 0.32, 3.75]
const EARTH_DIST = Math.hypot(EARTH_POS[0], EARTH_POS[1], EARTH_POS[2])
const EARTH_EL = Math.asin(EARTH_POS[1] / EARTH_DIST)
export const EARTH_DEFAULT_POSE: OrbitPose = { az: 0, el: EARTH_EL, dist: EARTH_DIST }

// Radial extent that must fit inside the free area, in body radii.
const SCENE_FIT_R: Record<string, number> = {
  sol: 1.85, // corona margin
  pulsar: 1.35,
  tierra: 1.06,
  luna: 1.06,
  marte: 1.06,
  jupiter: 1.06,
  saturno: 2.42, // rings (outer edge 2.3267)
  neptuno: 1.06,
}

// Jupiter with a side panel open: the Galilean moons orbit out to ~3 radii on a wide, flat ellipse,
// so they would run under the panel. Fit this much horizontal extent (body radii) in the free
// width, but never shrink the planet below SIDE_MIN_SCALE of its disc-only size, and shift it
// left by PANEL_BIAS x the panel width: moons on the right then still have room before the panel.
const SCENE_SIDE_R: Record<string, number> = { jupiter: 2.2 }
const SIDE_MIN_SCALE = 0.6
const SCENE_PANEL_BIAS: Record<string, number> = { jupiter: 0.2 }

export const FIT_MARGIN = 0.9

export const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b)
export const tanOf = (deg: number) => Math.tan((deg * Math.PI) / 360)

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

function sphericalDir(az: number, el: number): V3 {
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

/**
 * Off-axis view: the full viewport stays covered, the body is centred at the free area's centre
 * (viewport minus left/right/bottom insets) and the framing zooms out when needed so the body
 * plus its margin (corona, rings) fits inside the free area.
 */
export function computeView(
  id: string,
  cssW: number,
  cssH: number,
  inset: ViewInsets,
): ViewProjection {
  const W = Math.max(cssW, 1)
  const H = Math.max(cssH, 1)
  const left = Math.max(0, inset.left ?? 0)
  const right = Math.max(0, inset.right ?? 0)
  const bottom = Math.max(0, inset.bottom ?? 0)
  const freeW = Math.max(1, W - left - right)
  const freeH = Math.max(1, H - bottom)
  const bias = SCENE_PANEL_BIAS[id] ?? 0
  const lensX = clamp((left - right) / W - (2 * bias * right) / W, -0.95, 0.95)
  const lensY = clamp(bottom / H, 0, 0.95)
  const fitR = SCENE_FIT_R[id]
  const fov = sceneBaseFov(id)
  let fit = 1
  if (fitR !== undefined && fov > 0) {
    const D0 = sceneDefaultOrbit(id, 0).dist
    const tan = tanOf(fov)
    const r0 = ((H / 2) * (1 / Math.sqrt(Math.max(D0 * D0 - 1, 1e-6)))) / tan
    const allowed = FIT_MARGIN * Math.min(freeW, freeH) * 0.5
    fit = Math.max(1, (fitR * r0) / Math.max(allowed, 1e-3))
    const sideR = SCENE_SIDE_R[id]
    if (sideR !== undefined && right > 0) {
      const fitSide = (sideR * r0) / Math.max(FIT_MARGIN * freeW * 0.5, 1e-3)
      fit = Math.max(fit, Math.min(fitSide, fit / SIDE_MIN_SCALE))
    }
  }
  return { lensX, lensY, fit }
}

export function zoomBounds(
  id: string,
  cssW: number,
  cssH: number,
  inset: ViewInsets,
): { min: number; max: number } {
  const fov = sceneBaseFov(id)
  if (fov <= 0) return { min: 0, max: 0 }
  const D0 = sceneDefaultOrbit(id, 0).dist
  const view = computeView(id, cssW, cssH, inset)
  const fitR = SCENE_FIT_R[id] ?? 1
  const H = Math.max(cssH, 1)
  const W = Math.max(cssW, 1)
  const left = Math.max(0, inset.left ?? 0)
  const right = Math.max(0, inset.right ?? 0)
  const bottom = Math.max(0, inset.bottom ?? 0)
  const freeW = Math.max(1, W - left - right)
  const freeH = Math.max(1, H - bottom)
  const allowed = FIT_MARGIN * Math.min(freeW, freeH) * 0.5
  const f = H / 2 / (tanOf(fov) * view.fit)
  const min = Math.max(1.5, Math.sqrt(1 + ((fitR * f) / Math.max(allowed, 1e-3)) ** 2))
  return { min: Math.min(min, D0), max: 2.5 * D0 }
}

// --- Arrival approach splines ----------------------------------------------------------------
// Control points are spherical coordinates around the body in the final camera frame:
// (azimuth around the final view direction, elevation, distance factor in units of the final
// camera distance). Azimuth 0 = final framing side, +90deg = the body's right, 180deg = behind,
// 270deg = left. The final camera sits at (0, 0, 1.0) in these coordinates.

const ORBIT_PATH: V3[] = [
  [-0.55, 0.48, 2.8], // far away, off to one side
  [1.25, 0.14, 1.85], // flies past the body on its right
  [2.85, 0.72, 1.75], // swings around behind / over it
  [4.45, 0.16, 1.42], // comes in toward the body from the left
  [Math.PI * 2, 0, 1], // final framing
]

const SUN_PATH: V3[] = [
  [0.18, 1.48, 2.35], // high above the pole, far away
  [0.12, 1.08, 1.78],
  [0.07, 0.62, 1.4],
  [0.03, 0.2, 1.1],
  [0, 0, 1], // final framing
]

function evalSpline(pts: V3[], s: number): V3 {
  const n = pts.length
  const f = clamp(s, 0, 1) * (n - 1)
  const i = Math.min(Math.floor(f), n - 2)
  const t = f - i
  const p1 = pts[i]!
  const p2 = pts[i + 1]!
  const p0 = i > 0 ? pts[i - 1]! : ([2 * p1[0] - p2[0], 2 * p1[1] - p2[1], 2 * p1[2] - p2[2]] as V3)
  const p3 =
    i + 2 < n ? pts[i + 2]! : ([2 * p2[0] - p1[0], 2 * p2[1] - p1[1], 2 * p2[2] - p1[2]] as V3)
  const t2 = t * t
  const t3 = t2 * t
  const out: V3 = [0, 0, 0]
  for (let k = 0; k < 3; k++) {
    const a = p0[k]!
    const b = p1[k]!
    const c = p2[k]!
    const d = p3[k]!
    out[k] =
      0.5 *
      (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
  }
  return out
}

/**
 * Camera pose along an arrival approach: Catmull-Rom through the control points in the final
 * camera's frame, smoothstep time remap (ease-in and ease-out; decelerates into the final view).
 * `u` is 0..1. Always looks at the body centre; never closer than the distance floor.
 */
export function approachPose(kind: 'orbit' | 'sun', finalPose: OrbitPose, u: number): OrbitPose {
  const final = orbitCamera(finalPose)
  const D = finalPose.dist
  const path = kind === 'sun' ? SUN_PATH : ORBIT_PATH
  const s = clamp(u, 0, 1)
  const eased = s * s * (3 - 2 * s)
  const [azR, el, r] = evalSpline(path, eased)
  const er: V3 = [-final.fwd[0], -final.fwd[1], -final.fwd[2]]
  const ce = Math.cos(el)
  const sa = Math.sin(azR)
  const ca = Math.cos(azR)
  const se = Math.sin(el)
  const rr = Math.max(r, 0.35)
  let P: V3 = [
    D * rr * (se * final.up[0] + ce * (sa * final.right[0] + ca * er[0])),
    D * rr * (se * final.up[1] + ce * (sa * final.right[1] + ca * er[1])),
    D * rr * (se * final.up[2] + ce * (sa * final.right[2] + ca * er[2])),
  ]
  const len = Math.hypot(P[0], P[1], P[2]) || 1
  const MIN_DIST = 1.6 // well above the 1.4-radii floor
  if (len < MIN_DIST)
    P = [(P[0] / len) * MIN_DIST, (P[1] / len) * MIN_DIST, (P[2] / len) * MIN_DIST]
  const dist = Math.hypot(P[0], P[1], P[2])
  const outEl = Math.asin(clamp(P[1] / dist, -1, 1))
  const outAz = Math.atan2(P[0], P[2])
  return { az: outAz, el: outEl, dist }
}
