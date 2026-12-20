// Per-frame cameras of each scene, lens glare projection and body silhouette.
import { PLANET_BODY, PLANET_DIST, PULSAR, SUN } from './camera-scenes'
import { orbitCamera, sceneBaseFov } from './camera-orbit'
import { tanOf, type OrbitPose } from './camera-types'
import { cross, dot, norm, type V3 } from './renderer-math'
import { planetCam, sphereScreen, type BodyScreen } from './renderer-planets'
import { SUN_DIR } from './renderer-look'
import type { RenderState, SceneId } from './renderer-types'

type SceneCam = {
  pos: V3
  fwd: V3
  right: V3
  up: V3
}

type EarthCam = SceneCam & {
  sun: V3
  north: V3
  prime: V3
  spin0: number
}

// --- Earth camera (fixed framing) ----------------------------------------
const earthCam: EarthCam = (() => {
  const pos: V3 = [0, 0.32, 3.75]
  const fwd = norm([-pos[0], -pos[1], -pos[2]])
  const right = norm(cross(fwd, [0, 1, 0]))
  const up = cross(right, fwd)
  const sun = norm([1.0, 0.2, -0.5])
  const north = norm([-0.2, 0.96, 0.2])
  const prime = norm(cross([0, 0, 1], north).map((x) => -x))
  const east = cross(north, prime)
  const v0 = norm(pos)
  // Spin so that longitude +18E faces the camera.
  const spin0 = Math.atan2(dot(v0, east), dot(v0, prime)) - (18 * Math.PI) / 180
  return { pos, fwd, right, up, sun, north, prime, spin0 }
})()

// --- Sunset test camera (window.__spike.sunset) -----------------------------
// Looks at the body centre with the Sun `offDeg` inside the geometric limb,
// above the body: only limb refraction (and the sliver of disc that clears the
// limb) can show it. Sun centre sits at theta_limb - offDeg from the view axis.
const SUNSET_OFF_DEG: Record<number | 'earth', number> = {
  earth: 0.45,
  1: 1.0,
  2: 1.2,
  3: 1.2,
  4: 2.6,
}

function sunsetBasis(L: V3, dist: number, offDeg: number) {
  const phi = Math.asin(Math.min(1 / dist, 1)) - (offDeg * Math.PI) / 180
  const lp = L[1]
  const P = norm([-L[0] * lp, 1 - L[1] * lp, -L[2] * lp]) // world up, perpendicular to L
  const fwd = norm([
    L[0] * Math.cos(phi) - P[0] * Math.sin(phi),
    L[1] * Math.cos(phi) - P[1] * Math.sin(phi),
    L[2] * Math.cos(phi) - P[2] * Math.sin(phi),
  ])
  const pos: V3 = [-fwd[0] * dist, -fwd[1] * dist, -fwd[2] * dist]
  const right = norm(cross(fwd, [0, 1, 0]))
  const up = cross(right, fwd)
  return { pos, fwd, right, up }
}

function orbitFor(st: RenderState, id: SceneId): OrbitPose | undefined {
  return st.orbit?.[id]
}

function earthCamFor(st: RenderState, cache: Map<number, EarthCam>): EarthCam {
  if (!st.sunset) {
    const orb = orbitFor(st, 'tierra')
    if (orb) {
      const cam = orbitCamera(orb)
      return { ...earthCam, pos: cam.pos, fwd: cam.fwd, right: cam.right, up: cam.up }
    }
    return earthCam
  }
  const off = st.sunsetOffDeg ?? SUNSET_OFF_DEG.earth
  let c = cache.get(off)
  if (!c) {
    const b = sunsetBasis(earthCam.sun, 4.6, off) // farther than the default framing: room for the Sun above the limb
    const east = cross(earthCam.north, earthCam.prime)
    const v0 = norm(b.pos)
    // Same longitude (+18E) faces the camera as in the default framing.
    const spin0 = Math.atan2(dot(v0, east), dot(v0, earthCam.prime)) - (18 * Math.PI) / 180
    c = { ...earthCam, ...b, spin0 }
    cache.set(off, c)
  }
  return c
}

function planetCamFor(st: RenderState, body: number, id: SceneId) {
  if (st.sunset)
    return sunsetBasis(SUN_DIR, PLANET_DIST[body]!, st.sunsetOffDeg ?? SUNSET_OFF_DEG[body] ?? 1)
  const orb = orbitFor(st, id)
  return orb ? orbitCamera(orb) : planetCam(st.camTime ?? st.time, body)
}

function sunCamFor(st: RenderState) {
  return orbitCamera(orbitFor(st, 'sol') ?? { az: 0, el: 0, dist: SUN.dist })
}

function pulsarCamFor(st: RenderState) {
  return orbitCamera(orbitFor(st, 'pulsar') ?? { az: 0, el: 0, dist: PULSAR.dist })
}

function ftlCamFor(st: RenderState) {
  const orb = orbitFor(st, 'ftl') ?? { az: 0, el: 0, dist: 0 }
  return orbitCamera({ az: orb.az, el: orb.el, dist: 0 }, false)
}

function lensOf(st: RenderState) {
  return {
    lx: st.view?.lensX ?? 0,
    ly: st.view?.lensY ?? 0,
    fit: st.view?.fit ?? 1,
  }
}

function sceneTanHalf(id: SceneId, st: RenderState) {
  if (id === 'ftl') return tanOf(st.fovDeg)
  return tanOf(sceneBaseFov(id)) * lensOf(st).fit
}

function projectUv(
  cam: { fwd: V3; right: V3; up: V3 },
  dir: V3,
  aspect: number,
  tanHalf: number,
  lensX: number,
  lensY: number,
): [number, number] | null {
  const z = dot(dir, cam.fwd)
  if (z <= 0.05) return null
  const nx = dot(dir, cam.right) / (z * aspect * tanHalf) + lensX
  const ny = dot(dir, cam.up) / (z * tanHalf) + lensY
  return [(nx + 1) * 0.5, (1 - ny) * 0.5]
}

/**
 * Where the map frame's lens glare sits: the focused star on screen (the pulsar, else the Sun), seen
 * through the map camera. Its veil is weighted by the focus look, so it only shows in a star's view.
 */
function mapGlare(st: RenderState): [number, number] | null {
  const m = st.map
  if (!m) return null
  const star = m.bodies.find((b) => b.id === (m.focus?.id === 'pulsar' ? 'pulsar' : 'sol'))
  if (!star || !star.visible) return null
  return [star.x / m.w, star.y / m.h]
}

function glareFor(
  st: RenderState,
  id: SceneId,
  aspect: number,
  ec: (st: RenderState) => EarthCam,
): [number, number] | null {
  const { lx, ly } = lensOf(st)
  if (id === 'map') return mapGlare(st)
  const th = sceneTanHalf(id, st)
  if (id === 'sol' || id === 'pulsar') {
    // The body sits at the principal point (the free-area centre).
    return [(lx + 1) * 0.5, (1 - ly) * 0.5]
  }
  if (id === 'tierra') {
    return projectUv(ec(st), earthCam.sun, aspect, th, lx, ly)
  }
  const body = PLANET_BODY[id]
  if (body !== undefined) {
    return projectUv(planetCamFor(st, body, id), SUN_DIR, aspect, th, lx, ly)
  }
  return null
}

function isStillVisibility(st: RenderState): boolean {
  if (st.a === 'ftl' || st.a === 'map' || st.b === 'ftl') return false
  return !(st.velocity > 0 || (st.b !== undefined && st.mix > 0 && st.mix < 1))
}

function computeBodyScreen(
  st: RenderState,
  cssW: number,
  cssH: number,
  ec: (st: RenderState) => EarthCam,
): BodyScreen | null {
  if (!isStillVisibility(st)) return null
  const { lx, ly } = lensOf(st)
  const tanHalf = sceneTanHalf(st.a, st)
  if (st.a === 'sol') {
    const c = sunCamFor(st)
    return sphereScreen(c.pos, c.fwd, c.right, c.up, 1, tanHalf, cssW, cssH, lx, ly)
  }
  if (st.a === 'pulsar') {
    const robs = 1 / Math.sqrt(1 - 0.42)
    const c = pulsarCamFor(st)
    return sphereScreen(c.pos, c.fwd, c.right, c.up, robs, tanHalf, cssW, cssH, lx, ly)
  }
  if (st.a === 'tierra') {
    const c = ec(st)
    return sphereScreen(c.pos, c.fwd, c.right, c.up, 1, tanHalf, cssW, cssH, lx, ly)
  }
  const body = PLANET_BODY[st.a]
  if (body !== undefined) {
    const cam = planetCamFor(st, body, st.a)
    return sphereScreen(cam.pos, cam.fwd, cam.right, cam.up, 1, tanHalf, cssW, cssH, lx, ly)
  }
  return null
}

export interface CamerasApi {
  sunCamFor: (st: RenderState) => SceneCam
  pulsarCamFor: (st: RenderState) => SceneCam
  earthCamFor: (st: RenderState) => EarthCam
  planetCamFor: (st: RenderState, body: number, id: SceneId) => SceneCam
  ftlCamFor: (st: RenderState) => SceneCam
  lensOf: (st: RenderState) => { lx: number; ly: number; fit: number }
  sceneTanHalf: (id: SceneId, st: RenderState) => number
  glareFor: (st: RenderState, id: SceneId, aspect: number) => [number, number] | null
  computeBodyScreen: (st: RenderState, cssW: number, cssH: number) => BodyScreen | null
}

export function createCameras(): CamerasApi {
  const sunsetCache = new Map<number, EarthCam>()
  const ec = (st: RenderState) => earthCamFor(st, sunsetCache)
  return {
    sunCamFor: (st) => sunCamFor(st),
    pulsarCamFor: (st) => pulsarCamFor(st),
    earthCamFor: ec,
    planetCamFor: (st, body, id) => planetCamFor(st, body, id),
    ftlCamFor: (st) => ftlCamFor(st),
    lensOf: (st) => lensOf(st),
    sceneTanHalf: (id, st) => sceneTanHalf(id, st),
    glareFor: (st, id, aspect) => glareFor(st, id, aspect, ec),
    computeBodyScreen: (st, cssW, cssH) => computeBodyScreen(st, cssW, cssH, ec),
  }
}
