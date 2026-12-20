// Planet camera, Galilean moons, moon transit search and the projected body silhouette.
import { PLANET_DIST } from './camera-scenes'
import { cross, dot, norm, type V3 } from './renderer-math'
import { SUN_DIR } from './renderer-look'

export function planetCam(t: number, body: number) {
  const az = 0.85 + t * 0.045
  const el = 0.16 + 0.05 * Math.sin(t * 0.02)
  const d = PLANET_DIST[body]!
  const pos: V3 = [
    d * Math.sin(az) * Math.cos(el),
    d * Math.sin(el),
    d * Math.cos(az) * Math.cos(el),
  ]
  const fwd = norm([-pos[0], -pos[1], -pos[2]])
  const right = norm(cross(fwd, [0, 1, 0]))
  const up = cross(right, fwd)
  return { pos, fwd, right, up }
}

// --- Galilean moons (must match planets.wgsl) --------------------------------
const MOON_RAD = [0.042, 0.036, 0.06, 0.055]
const MOON_ORB = [1.75, 2.05, 2.45, 2.85]
const MOON_SPD = [0.00714, 0.00435, 0.0027, 0.00167]
const MOON_PH = [0.7, 2.4, 4.1, 5.3]
const MOON_PLANE_TILT = (15 * Math.PI) / 180
const MOON_PHASE0 = 2.64
function moonOrbit() {
  const up: V3 = [0, 1, 0]
  const L = SUN_DIR
  const hl: V3 = [L[0], 0, L[2]]
  const hlLen = Math.hypot(hl[0], hl[1], hl[2]) || 1
  const h: V3 = [hl[0] / hlLen, 0, hl[2] / hlLen]
  const cb = Math.cos(MOON_PLANE_TILT)
  const sb = Math.sin(MOON_PLANE_TILT)
  const n = norm([up[0] * cb - h[0] * sb, up[1] * cb - h[1] * sb, up[2] * cb - h[2] * sb])
  const e1 = norm(cross(h, up))
  const e2 = cross(n, e1)
  return { e1, e2, n }
}
const MOON_BASIS = moonOrbit()
function moonWorld(k: number, t: number): V3 {
  const b = MOON_BASIS
  const a = MOON_PHASE0 + MOON_PH[k]! + t * MOON_SPD[k]! * 6.2831853
  const orb = MOON_ORB[k]!
  const wob = 0.012 * Math.sin(a * 3 + k)
  return [
    b.e1[0] * Math.cos(a) * orb + b.e2[0] * Math.sin(a) * orb + b.n[0] * wob,
    b.e1[1] * Math.cos(a) * orb + b.e2[1] * Math.sin(a) * orb + b.n[1] * wob,
    b.e1[2] * Math.cos(a) * orb + b.e2[2] * Math.sin(a) * orb + b.n[2] * wob,
  ]
}

type TransitCam = {
  pos: V3
  fwd: V3
  right: V3
  up: V3
}

function transitProj(cam: TransitCam, tanHalf: number, P: V3): [number, number] {
  const v: V3 = [P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]]
  const z = dot(v, cam.fwd)
  return [dot(v, cam.right) / (z * tanHalf), dot(v, cam.up) / (z * tanHalf)]
}

function transitShadowPoint(j: number, T: number): V3 | null {
  const wc = moonWorld(j, T)
  const c = dot(wc, SUN_DIR)
  const b2 = dot(wc, wc) - c * c
  if (c <= 0 || b2 >= 1) return null
  const s = c - Math.sqrt(Math.max(1 - b2, 0))
  return [wc[0] - SUN_DIR[0] * s, wc[1] - SUN_DIR[1] * s, wc[2] - SUN_DIR[2] * s]
}

function countOtherShadows(k: number, T: number, cam: TransitCam, tanHalf: number): number {
  let others = 0
  for (let j = 0; j < 4; j++) {
    if (j === k) continue
    const pj = transitShadowPoint(j, T)
    if (!pj) continue
    if (dot(pj, cam.pos) - 1 <= 0.15) continue
    const q = transitProj(cam, tanHalf, pj)
    if (Math.hypot(q[0], q[1]) < 0.68) others++
  }
  return others
}

function transitScore(k: number, T: number, cam: TransitCam, tanHalf: number): number {
  const wc = moonWorld(k, T)
  const p = transitShadowPoint(k, T)
  if (!p) return -1e9
  const vis = dot(p, cam.pos) - 1
  if (vis <= 0.15) return -1e9
  const pp = transitProj(cam, tanHalf, p)
  const pw = transitProj(cam, tanHalf, wc)
  const rDisc = Math.hypot(pp[0], pp[1])
  const sep = Math.hypot(pp[0] - pw[0], pp[1] - pw[1])
  const vv: V3 = [wc[0] - cam.pos[0], wc[1] - cam.pos[1], wc[2] - cam.pos[2]]
  const len = Math.hypot(vv[0], vv[1], vv[2])
  const rm = MOON_RAD[k]! / (Math.max(len, 0.1) * tanHalf)
  const others = countOtherShadows(k, T, cam, tanHalf)
  const target =
    -Math.abs(rDisc - 0.35) + Math.min(sep - rm * 2, 1) * 2 + Math.min(Math.max(vis, 0), 2) * 0.5
  return target - 5 * others
}

// Find a time + camera for `transit(moonIndex)` so that moon's shadow lands
// on Jupiter's disc, well framed, isolated and not hidden behind the moon.
export function findMoonTransit(moonIndex: number): { time: number; camTime: number } {
  const k = Math.max(0, Math.min(3, Math.floor(moonIndex)))
  const camTime = 16
  const cam = planetCam(camTime, 2)
  const tanHalf = Math.tan((34 * Math.PI) / 360)
  const period = 1 / MOON_SPD[k]!
  let bestScore = -1e9
  let bestT = 0
  const coarse = 0.05
  for (let T = 0; T < period * 10; T += coarse) {
    const sc = transitScore(k, T, cam, tanHalf)
    if (sc > bestScore) {
      bestScore = sc
      bestT = T
    }
  }
  for (let T = bestT - coarse; T <= bestT + coarse; T += 0.0025) {
    const sc = transitScore(k, T, cam, tanHalf)
    if (sc > bestScore) {
      bestScore = sc
      bestT = T
    }
  }
  return { time: bestT, camTime }
}

// --- getBodyScreen(): exact perspective silhouette of a framed sphere ------
export interface BodyScreen {
  x: number // CSS px, relative to the canvas left edge
  y: number // CSS px, relative to the canvas top edge
  r: number // CSS px radius (Saturn: the planet, not the rings)
}

export function sphereScreen(
  ro: V3,
  fwd: V3,
  right: V3,
  up: V3,
  rad: number,
  tanHalf: number,
  cssW: number,
  cssH: number,
  lensX = 0,
  lensY = 0,
): BodyScreen {
  const f = (cssH * 0.5) / tanHalf
  const v: V3 = [-ro[0], -ro[1], -ro[2]]
  const cx = dot(v, right)
  const cy = dot(v, up)
  const cz = dot(v, fwd)
  const d2 = cx * cx + cy * cy + cz * cz
  const K = d2 - rad * rad
  // Silhouette conic in image-plane coordinates (u, v) in tan units:
  // A u^2 + B v^2 + C u v + D u + E v + F = 0.
  const A = cx * cx - K
  const B = cy * cy - K
  const Cc = 2 * cx * cy
  const D = 2 * cx * cz
  const E = 2 * cy * cz
  const F = cz * cz - K
  const det = 4 * A * B - Cc * Cc
  let u0 = 0
  let v0 = 0
  if (Math.abs(det) > 1e-12) {
    u0 = (Cc * E - 2 * B * D) / det
    v0 = (Cc * D - 2 * A * E) / det
  }
  const F0 = A * u0 * u0 + B * v0 * v0 + Cc * u0 * v0 + D * u0 + E * v0 + F
  const Kc = -F0
  const tr = A + B
  const diff = A - B
  const disc = Math.sqrt(Math.max(diff * diff + Cc * Cc, 0))
  const l1 = 0.5 * (tr + disc)
  const l2 = 0.5 * (tr - disc)
  const a = Kc / l1 > 0 ? Math.sqrt(Kc / l1) : 0
  const b = Kc / l2 > 0 ? Math.sqrt(Kc / l2) : 0
  return {
    x: cssW * 0.5 * (1 + lensX) + u0 * f,
    y: cssH * 0.5 * (1 - lensY) - v0 * f,
    r: 0.5 * (a + b) * f,
  }
}
