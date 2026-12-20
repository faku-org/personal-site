// System map: a real 3D world with bodies on circular ecliptic orbits (Y up) around the Sun,
// shared by the adapter (hit-testing, DOM labels, halo) and the renderer (map.wgsl, orbits.wgsl).
//
// The order here is the route's body order; indexes match the arrays passed to the shaders.

import { BODY_IDS, type BodyId } from './api/contract'

// The route's body order is the contract's body list.
export const MAP_BODIES: readonly BodyId[] = BODY_IDS

/** Floats per body in the shader buffer: (x, y, r, index) and (orbit, rx, ry, 0; the Sun: pan). */
export const MAP_STRIDE = 8

// Sizes and distances are compressed with separate exponents (Faku #56: "una escala mucho mas real
// de distancias y tamaños"). Sizes keep the planets readable discs (the Sun 7x Earth, not 109x);
// distances are far less compressed (sqrt), so the focused body owns the frame and Mars is a dot
// from Earth. A moon's size is its real ratio to its parent; its orbit follows the distance law.
export const MAP_SIZE_EXP = 0.42
export const MAP_DIST_EXP = 0.5
const EARTH_KM = 6371
const toR = (km: number) => (km / EARTH_KM) ** MAP_SIZE_EXP
const toD = (km: number) => (km / EARTH_KM) ** MAP_DIST_EXP
const DEG = Math.PI / 180

export const MAP_FOV_Y = 38 * DEG
export const MAP_PITCH_MIN = 6 * DEG
export const MAP_PITCH_MAX = 88 * DEG
export const MAP_DIST_MIN = 1.2
const MAP_DIST_MAX_FACTOR = 2.2
const MAP_TARGET_MAX = 3200

export interface MapWorldBody {
  id: BodyId
  /** World radius in units. */
  radius: number
  /** 0 none, 1 solar orbit, 2 orbit around Earth (Luna). */
  orbit: 0 | 1 | 2
  /** Orbit centre in world units (the Sun at the origin; Luna's is Earth). */
  center: [number, number, number]
  orbitDist: number
  /** Orbit phase in radians (0 when not orbiting). */
  phase: number
  /** World position in units. */
  pos: [number, number, number]
}

const SALTO_KM = 7.375e9

interface WorldSpec {
  id: BodyId
  radius: number
  orbit: 0 | 1 | 2
  center?: 'tierra'
  orbitKm?: number
  phaseDeg?: number
}

// Real radii (km, by MAP_SIZE_EXP) and orbit distances (km, by MAP_DIST_EXP). Luna's size is its real
// ratio to Earth. Salto is a symbol.
const WORLD_SPECS: readonly WorldSpec[] = [
  { id: 'sol', radius: toR(696000), orbit: 0 },
  { id: 'tierra', radius: toR(6371), orbit: 1, orbitKm: 149.6e6, phaseDeg: 215 },
  {
    id: 'luna',
    radius: toR(6371) * (1737 / 6371),
    orbit: 2,
    center: 'tierra',
    orbitKm: 384400,
    phaseDeg: 250,
  },
  { id: 'marte', radius: toR(3390), orbit: 1, orbitKm: 228.0e6, phaseDeg: 250 },
  { id: 'jupiter', radius: toR(69911), orbit: 1, orbitKm: 778.5e6, phaseDeg: 200 },
  { id: 'saturno', radius: toR(58232), orbit: 1, orbitKm: 1.4267e9, phaseDeg: 232 },
  { id: 'neptuno', radius: toR(24622), orbit: 1, orbitKm: 4.4951e9, phaseDeg: 196 },
  // Salto: a probe at the Kuiper belt's outer edge (~49 AU), past Neptune.
  { id: 'salto', radius: 0.8, orbit: 1, orbitKm: SALTO_KM, phaseDeg: 218 },
]

function buildWorld(): MapWorldBody[] {
  const out: MapWorldBody[] = []
  const byId = new Map<BodyId, MapWorldBody>()
  for (const s of WORLD_SPECS) {
    let center: [number, number, number] = [0, 0, 0]
    let orbitDist = 0
    let phase = 0
    let pos: [number, number, number] = [0, 0, 0]
    if (s.orbitKm !== undefined && s.phaseDeg !== undefined) {
      orbitDist = toD(s.orbitKm)
      phase = s.phaseDeg * DEG
      if (s.center === 'tierra') {
        const earth = byId.get('tierra')!
        center = [earth.pos[0], earth.pos[1], earth.pos[2]]
      }
      pos = [
        center[0] + orbitDist * Math.cos(phase),
        center[1],
        center[2] + orbitDist * Math.sin(phase),
      ]
    }
    const body: MapWorldBody = {
      id: s.id,
      radius: s.radius,
      orbit: s.orbit,
      center,
      orbitDist,
      phase,
      pos,
    }
    out.push(body)
    byId.set(body.id, body)
  }
  return out
}

export const MAP_WORLD: readonly MapWorldBody[] = buildWorld()
const WORLD_BY_ID = new Map<BodyId, MapWorldBody>(MAP_WORLD.map((b) => [b.id, b]))
export function mapWorldOf(id: BodyId): MapWorldBody {
  return WORLD_BY_ID.get(id)!
}

export interface MapBody {
  id: BodyId
  /** CSS pixels relative to the canvas box. */
  x: number
  y: number
  r: number
  /** 0 none, 1 solar orbit, 2 orbit around Earth (Luna). */
  orbit: 0 | 1 | 2
  /** Screen-space ellipse semi-axes (0: world orbits draw in orbits.wgsl). */
  rx: number
  ry: number
  visible: boolean
}

export interface MapLayout {
  bodies: MapBody[]
  /** Unused by the 3D world; kept for layout compatibility. */
  orbitK: number
  w: number
  h: number
  /** Lowest vertical pan: always 0 (no portrait tall world). */
  panMin: number
}

export interface MapProjectedBody {
  id: BodyId
  x: number
  y: number
  r: number
  depth: number
  visible: boolean
  /** Near-camera fade, 0..1: bodies much closer to the camera than the target fade out. */
  fade: number
  world: [number, number, number]
  radius: number
}

/**
 * Orbit camera around a target (target.y is 0: every body is on the ecliptic).
 */
export interface MapCamera {
  yaw: number
  pitch: number
  dist: number
  target: [number, number, number]
}

export interface MapView {
  pos: [number, number, number]
  right: [number, number, number]
  up: [number, number, number]
  fwd: [number, number, number]
  dist: number
  focal: number
  /** Principal point (CSS px): where the optical axis meets the canvas. */
  cx: number
  cy: number
}

/** Principal point in CSS px, canvas-relative. The canvas centre unless a panel takes part of it. */
export type MapPrincipal = readonly [number, number]

export interface ProjectedPoint {
  x: number
  y: number
  zv: number
}

export interface ProjectedMap {
  layout: MapLayout
  bodies: MapProjectedBody[]
  orbits: Float32Array<ArrayBuffer>
  cam: {
    pos: [number, number, number]
    rowX: [number, number, number]
    rowY: [number, number, number]
    rowZ: [number, number, number]
    dist: number
    focal: number
    cx: number
    cy: number
    aspect: number
    time: number
  }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

function clampTarget(x: number, z: number): [number, number, number] {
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

function projectWithView(view: MapView, p: readonly [number, number, number]): ProjectedPoint {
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

// Smallest drawn disc (CSS px): the system is mostly empty space, so a body far away stays a findable
// dot (map.wgsl adds a soft glow under it) and its label.
const MIN_PX: Partial<Record<BodyId, number>> = {
  sol: 10,
  jupiter: 5.5,
  saturno: 5.5,
  salto: 7,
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

function displayRadius(id: BodyId, rPx: number): number {
  return Math.max(rPx, MIN_PX[id] ?? 4.5)
}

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

/** Extent of every body (disc + ring clearance + label) on screen, and whether they all sit in the safe area. */
function overviewFit(cam: MapCamera, w: number, h: number): { ok: boolean; box: Box } {
  const view = mapView(cam, w, h)
  const safe: Box = { left: 0.06 * w, right: 0.94 * w, top: 0.14 * h, bottom: 0.88 * h }
  const route: Box | null =
    w > PHONE_MAX_W ? { left: 0, right: ROUTE_COL_W, top: h - ROUTE_COL_H, bottom: h } : null
  const box: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  let ok = true
  for (const b of MAP_WORLD) {
    const p = projectWithView(view, b.pos)
    if (!(p.zv > b.radius * 1.2 + 0.05)) return { ok: false, box }
    const r = displayRadius(b.id, (b.radius * view.focal) / p.zv)
    const gap = r + mapRingClearance(r) + 4
    const labelTop = b.id === 'luna' ? p.y - gap - LABEL_H : p.y + gap
    const labelBottom = b.id === 'luna' ? p.y - gap : p.y + gap + LABEL_H
    const minX = Math.min(p.x - r, p.x - LABEL_HALF_W)
    const maxX = Math.max(p.x + r, p.x + LABEL_HALF_W)
    const minY = Math.min(p.y - r, labelTop)
    const maxY = Math.max(p.y + r, labelBottom)
    box.left = Math.min(box.left, minX)
    box.right = Math.max(box.right, maxX)
    box.top = Math.min(box.top, minY)
    box.bottom = Math.max(box.bottom, maxY)
    if (minX < safe.left || maxX > safe.right || minY < safe.top || maxY > safe.bottom) ok = false
    if (route && minX < route.right && maxX > route.left && minY < route.bottom && maxY > route.top)
      ok = false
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
