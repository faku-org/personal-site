// System-map state of the scene controller: camera cache, orbit fly, moon reveal and hit tests.
import { clamp } from '../camera'
import { PLANET_BODY, PLANET_DIST, PULSAR, SUN } from '../camera-scenes'
import {
  MAP_PITCH_MAX,
  MAP_PITCH_MIN,
  clampMapCamera,
  mapHit,
  mapIndexOf,
  mapUniform,
  mapWorldOf,
  overviewCamera,
  panMapCamera,
  projectMap,
  zoomMapCamera,
  type MapCamera,
} from '../map'
import type { MapRenderState } from '../renderer'
import type { BodyId } from './contract'
import type { AdapterState, MapCache } from './adapter-state'

export interface MapApi {
  moonWanted: () => boolean
  updateMoon: (dt: number) => void
  layoutFor: (w: number, h: number) => MapCache
  updatePan: (dt: number) => void
  layoutNow: () => MapCache
  current: () => MapRenderState
  canvasBox: () => { left: number; top: number; w: number; h: number } | null
  hitAt: (x: number, y: number) => BodyId | null
  zoomBy: (factor: number, clientX?: number, clientY?: number) => boolean
  pan: (fromX: number, fromY: number, toX: number, toY: number) => boolean
  commitCamera: () => void
  cancelFly: () => void
  startFly: (body: BodyId) => void
  flyU: () => number
}

const FLY_S = 2.4

function cloneCam(cam: MapCamera): MapCamera {
  return { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, target: [...cam.target] }
}

function sameCam(a: MapCamera, b: MapCamera): boolean {
  return (
    a.yaw === b.yaw &&
    a.pitch === b.pitch &&
    a.dist === b.dist &&
    a.target[0] === b.target[0] &&
    a.target[1] === b.target[1] &&
    a.target[2] === b.target[2]
  )
}

function easeInOutCubic(u: number): number {
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
}

function sceneDistRadii(id: BodyId): number {
  if (id === 'sol') return SUN.dist
  if (id === 'pulsar') return PULSAR.dist
  if (id === 'tierra') return 3.75
  if (id === 'salto') return 6
  const index = PLANET_BODY[id]
  return index === undefined ? 1 : PLANET_DIST[index]!
}

function mapMoonWanted(s: AdapterState) {
  const near = (b: BodyId | null) => b === 'tierra' || b === 'luna'
  return near(s.mapHighlight) || near(s.trip ? s.trip.toBody : s.body)
}

function updateMapMoon(s: AdapterState, dt: number) {
  const target = mapMoonWanted(s) ? 1 : 0
  s.mapMoon = target + (s.mapMoon - target) * Math.exp(-dt * 8)
  if (Math.abs(s.mapMoon - target) < 0.004) s.mapMoon = target
}

function mapLayoutFor(s: AdapterState, w: number, h: number): MapCache {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  let c = s.mapCache
  const overview = c && c.w === W && c.h === H ? c.overview : overviewCamera(W, H)
  if (!s.mapCamMoved && !s.mapFly && (s.mapCamW !== W || s.mapCamH !== H)) {
    s.mapCam = cloneCam(overview)
    s.mapCamW = W
    s.mapCamH = H
  }
  const cam = s.mapCam
  if (!c || c.w !== W || c.h !== H) {
    const projected = projectMap(cam, W, H)
    c = {
      w: W,
      h: H,
      cam: cloneCam(cam),
      overview,
      projected,
      layout: projected.layout,
      data: mapUniform(projected.layout, 0),
    }
    s.mapCache = c
    return c
  }
  if (!sameCam(c.cam, cam)) {
    const projected = projectMap(cam, W, H)
    c = {
      ...c,
      cam: cloneCam(cam),
      overview,
      projected,
      layout: projected.layout,
      data: mapUniform(projected.layout, 0),
    }
    s.mapCache = c
  }
  return c
}

function noteMapChange(s: AdapterState) {
  s.emit({ type: 'map-pan', y: 0 })
  if (!s.loop) s.tripApi.renderStillOnce()
}

function canvasBox(s: AdapterState) {
  if (!s.canvas) return null
  // Layout box without the inset translate (offset* and client* ignore transforms).
  let left = s.canvas.offsetLeft
  let top = s.canvas.offsetTop
  const parent = s.canvas.offsetParent
  if (parent) {
    const p = parent.getBoundingClientRect()
    left += p.left
    top += p.top
  }
  return { left, top, w: s.canvas.clientWidth, h: s.canvas.clientHeight }
}

function mapLayoutNow(s: AdapterState): MapCache {
  const box = canvasBox(s)
  return mapLayoutFor(s, box?.w || s.cssW, box?.h || s.cssH)
}

/** End a running fly (keeping the current camera) and mark the camera as user-moved. */
function cancelMapFly(s: AdapterState) {
  const hadFly = !!s.mapFly
  mapLayoutNow(s)
  s.mapFly = null
  s.mapCamMoved = true
  if (hadFly) noteMapChange(s)
}

/** Clamp the map camera (call after direct field edits) and notify listeners. */
function commitMapCamera(s: AdapterState) {
  const m = mapLayoutNow(s)
  s.mapCam = clampMapCamera(s.mapCam, m.overview.dist)
  noteMapChange(s)
}

/** Zoom toward a screen point (client coords when given; fallback target when omitted). */
function zoomMapBy(s: AdapterState, factor: number, clientX?: number, clientY?: number): boolean {
  if (!Number.isFinite(factor) || factor <= 0) return false
  // The scroll-out that started the pull-back keeps sending zoom-out: it must not cut it short.
  if (s.mapFly && factor >= 1) return false
  cancelMapFly(s)
  const m = mapLayoutNow(s)
  const box = canvasBox(s)
  const cursor: [number, number] | null =
    box && clientX !== undefined && clientY !== undefined
      ? [clientX - box.left, clientY - box.top]
      : null
  const next = zoomMapCamera(s.mapCam, factor, m.w, m.h, cursor, m.overview.dist)
  const changed = !sameCam(next, s.mapCam)
  s.mapCam = next
  if (!changed) return false
  commitMapCamera(s)
  return true
}

/** Grab-pan from one client point to another. */
function panMap(s: AdapterState, fromX: number, fromY: number, toX: number, toY: number): boolean {
  cancelMapFly(s)
  const box = canvasBox(s)
  if (!box) return false
  const m = mapLayoutFor(s, box.w, box.h)
  const from: [number, number] = [fromX - box.left, fromY - box.top]
  const to: [number, number] = [toX - box.left, toY - box.top]
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1e-4) return false
  const next = panMapCamera(s.mapCam, m.w, m.h, from, to)
  if (next === s.mapCam) return false
  if (next.target[0] === s.mapCam.target[0] && next.target[2] === s.mapCam.target[2]) return false
  s.mapCam = next
  commitMapCamera(s)
  return true
}

function startMapFly(s: AdapterState, body: BodyId) {
  const box = canvasBox(s)
  const w = Math.max(box?.w || s.cssW || 1, 1)
  const h = Math.max(box?.h || s.cssH || 1, 1)
  const to = overviewCamera(w, h)
  s.mapCamW = w
  s.mapCamH = h
  s.mapCamMoved = false
  s.mapVelYaw = 0
  s.mapVelPitch = 0
  s.mapCache = null
  if (s.R.motion === 'reduced') {
    s.mapCam = cloneCam(to)
    s.mapFly = null
    return
  }
  const wb = mapWorldOf(body)
  const from = clampMapCamera(
    {
      yaw: to.yaw,
      pitch: to.pitch,
      target: [wb.pos[0], 0, wb.pos[2]],
      dist: sceneDistRadii(body) * wb.radius,
    },
    to.dist,
  )
  s.mapCam = from
  s.mapFly = { from, to, t0: performance.now() }
}

function flyProgress(s: AdapterState): number {
  if (!s.mapFly) return 1
  return clamp((performance.now() - s.mapFly.t0) / (FLY_S * 1000), 0, 1)
}

function updateMapPan(s: AdapterState, dt: number) {
  if (s.cameraMode !== 'map') return
  if (s.mapFly) {
    const fly = s.mapFly
    const u = flyProgress(s)
    const e = easeInOutCubic(u)
    const from = fly.from
    const to = fly.to
    const dist = Math.exp(Math.log(from.dist) + (Math.log(to.dist) - Math.log(from.dist)) * e)
    // The target follows the distance, not the time: while the camera is still close the body
    // stays centred, and the view slides to the system centre only as it opens up.
    const k = to.dist !== from.dist ? clamp((dist - from.dist) / (to.dist - from.dist), 0, 1) : e
    s.mapCam = {
      yaw: to.yaw,
      pitch: to.pitch,
      dist,
      target: [
        from.target[0] + (to.target[0] - from.target[0]) * k,
        0,
        from.target[2] + (to.target[2] - from.target[2]) * k,
      ],
    }
    if (u >= 1) {
      s.mapCam = {
        yaw: to.yaw,
        pitch: to.pitch,
        dist: to.dist,
        target: [to.target[0], 0, to.target[2]],
      }
      s.mapFly = null
      s.mapCamMoved = false
    }
    noteMapChange(s)
    return
  }
  if (s.mapDrag || s.pointers.size > 0) return
  if (s.R.motion === 'reduced') {
    s.mapVelYaw = 0
    s.mapVelPitch = 0
    return
  }
  const yaw0 = s.mapCam.yaw
  const pitch0 = s.mapCam.pitch
  if (Math.abs(s.mapVelYaw) > 1e-3 || Math.abs(s.mapVelPitch) > 1e-3) {
    s.mapCam.yaw += s.mapVelYaw * dt
    const p0 = s.mapCam.pitch
    const p1 = clamp(p0 + s.mapVelPitch * dt, MAP_PITCH_MIN, MAP_PITCH_MAX)
    if ((p0 <= MAP_PITCH_MIN && s.mapVelPitch < 0) || (p0 >= MAP_PITCH_MAX && s.mapVelPitch > 0)) {
      s.mapVelPitch = 0
    }
    s.mapCam.pitch = p1
    if (p1 === MAP_PITCH_MIN || p1 === MAP_PITCH_MAX) s.mapVelPitch = 0
    const decay = Math.exp(-dt * 3.6)
    s.mapVelYaw *= decay
    s.mapVelPitch *= decay
    if (Math.abs(s.mapVelYaw) < 1e-3) s.mapVelYaw = 0
    if (Math.abs(s.mapVelPitch) < 1e-3) s.mapVelPitch = 0
    if (s.mapCam.yaw !== yaw0 || s.mapCam.pitch !== pitch0) noteMapChange(s)
  }
}

function currentMap(s: AdapterState): MapRenderState {
  const sel = s.trip ? s.trip.toBody : s.body
  const m = mapLayoutNow(s)
  return {
    data: m.data,
    selected: mapIndexOf(sel),
    highlight: mapIndexOf(s.mapHighlight),
    moon: s.loop ? s.mapMoon : mapMoonWanted(s) ? 1 : 0,
    w: m.w,
    h: m.h,
    bodies: m.projected.bodies,
    orbits: m.projected.orbits,
    cam: { ...m.projected.cam, time: s.simTime },
  }
}

// Map body under client coordinates (live map only, like the labels and the layer tiles).
function mapHitAt(s: AdapterState, x: number, y: number): BodyId | null {
  const box = canvasBox(s)
  if (!box || box.w === 0 || box.h === 0 || s.trip || !s.ready || !s.R.sceneEnabled) return null
  const m = mapLayoutFor(s, box.w, box.h)
  const skip = mapMoonWanted(s) ? undefined : 'luna'
  return mapHit(m.layout, x - box.left, y - box.top, 0, skip)?.id ?? null
}

export function createMapApi(s: AdapterState): MapApi {
  return {
    moonWanted: () => mapMoonWanted(s),
    updateMoon: (dt) => updateMapMoon(s, dt),
    layoutFor: (w, h) => mapLayoutFor(s, w, h),
    updatePan: (dt) => updateMapPan(s, dt),
    layoutNow: () => mapLayoutNow(s),
    current: () => currentMap(s),
    canvasBox: () => canvasBox(s),
    hitAt: (x, y) => mapHitAt(s, x, y),
    zoomBy: (factor, x, y) => zoomMapBy(s, factor, x, y),
    pan: (fromX, fromY, toX, toY) => panMap(s, fromX, fromY, toX, toY),
    commitCamera: () => commitMapCamera(s),
    cancelFly: () => cancelMapFly(s),
    startFly: (body) => startMapFly(s, body),
    flyU: () => flyProgress(s),
  }
}
