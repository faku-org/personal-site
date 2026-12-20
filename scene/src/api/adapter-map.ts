// System-map state of the scene controller: camera cache, orbit fly, moon reveal and hit tests.
import { clamp, insetLens } from '../camera'
import {
  MAP_PITCH_MAX,
  MAP_PITCH_MIN,
  clampMapCamera,
  mapHit,
  mapIndexOf,
  mapUniform,
  overviewCamera,
  panMapCamera,
  projectMap,
  zoomMapCamera,
  type MapCamera,
  type MapPrincipal,
} from '../map'
import { mapZoomEnterBody } from '../map-fly'
import { mapFocusWeight, parkDist } from '../map-park'
import type { MapRenderState } from '../renderer'
import type { BodyId } from './contract'
import type { AdapterState, MapCache } from './adapter-state'
import {
  flyProgress,
  mapHomeCamera,
  parkedCamera,
  startFlyTo,
  startMapFly,
  stepMapFly,
} from './adapter-map-fly'
import { canvasBox, cloneCam, noteMapChange, sameCam } from './adapter-map-util'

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
  startFly: (body: BodyId, from: MapCamera | null) => void
  startMoveIn: (body: BodyId) => number | null
  flyU: () => number
  /** Camera the loop draws now: the parked body view, or the map camera (flying or not). */
  liveCamera: (now?: number) => MapCamera
  /** The body the frame is a view of: parked at, leaving or entering (null in the open map). */
  focusBody: () => BodyId | null
  /** Closeness weight (0..1) of the body view for a camera; 0 without a focus body. */
  focusWeight: (cam: MapCamera, w: number, h: number, now?: number) => number
  /** Render state of the map for a camera (FTL frames hold cameras of their own). */
  stateFor: (cam: MapCamera, focus: BodyId | null, now?: number) => MapRenderState
}

/** A zoom-in that enters a body asks the host once; it is not repeated for this long (ms). */
const ENTER_COOLDOWN_MS = 1500

function mapMoonWanted(s: AdapterState) {
  const near = (b: BodyId | null) => b === 'tierra' || b === 'luna'
  return near(s.mapHighlight) || near(s.trip ? s.trip.toBody : s.body)
}

function updateMapMoon(s: AdapterState, dt: number) {
  const target = mapMoonWanted(s) ? 1 : 0
  s.mapMoon = target + (s.mapMoon - target) * Math.exp(-dt * 8)
  if (Math.abs(s.mapMoon - target) < 0.004) s.mapMoon = target
}

/** The body the frame is a view of: the one the camera is parked at, leaving or entering. */
function focusBodyId(s: AdapterState): BodyId | null {
  const fly = s.mapFly
  if (fly) return fly.legs[fly.leg]!.focus
  if (s.cameraMode === 'focus') return s.trip ? s.trip.toBody : s.body
  // A move-in has landed but its trip has not ended yet.
  return s.trip?.kind === 'fly' ? s.trip.toBody : null
}

/** The camera the loop draws now. */
function liveCamera(s: AdapterState, now: number): MapCamera {
  if (s.mapFly || s.cameraMode === 'map') return s.mapCam
  return parkedCamera(s, s.trip ? s.trip.toBody : s.body, now)
}

function focusWeight(
  s: AdapterState,
  cam: MapCamera,
  focus: BodyId | null,
  w: number,
  h: number,
  now: number,
): number {
  if (!focus) return 0
  return mapFocusWeight(cam.dist, parkDist(focus, w, h, s.orbitApi.insetAt(now)))
}

/**
 * Principal point: the panel's free-area centre in a body view (the old view inset, same easing), the
 * canvas centre in the map, mixing by the focus weight in between.
 */
function principal(
  s: AdapterState,
  w: number,
  h: number,
  weight: number,
  now: number,
): MapPrincipal {
  if (weight <= 0) return [w * 0.5, h * 0.5]
  const { lensX, lensY } = insetLens(w, h, s.orbitApi.insetAt(now))
  const fx = (lensX + 1) * 0.5 * w
  const fy = (1 - lensY) * 0.5 * h
  return [w * 0.5 + (fx - w * 0.5) * weight, h * 0.5 + (fy - h * 0.5) * weight]
}

function samePc(a: MapPrincipal, b: MapPrincipal) {
  return a[0] === b[0] && a[1] === b[1]
}

function mapFrame(
  s: AdapterState,
  w: number,
  h: number,
  cam: MapCamera,
  focus: BodyId | null,
  now: number,
): MapCache {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  const c = s.mapCache
  const overview = c && c.w === W && c.h === H ? c.overview : overviewCamera(W, H)
  const weight = focusWeight(s, cam, focus, W, H, now)
  const pc = principal(s, W, H, weight, now)
  if (
    c &&
    c.w === W &&
    c.h === H &&
    c.focusId === focus &&
    c.focusW === weight &&
    samePc(c.pc, pc) &&
    sameCam(c.cam, cam)
  ) {
    return c
  }
  const projected = projectMap(cam, W, H, pc)
  const next: MapCache = {
    w: W,
    h: H,
    cam: cloneCam(cam),
    overview,
    pc,
    focusId: focus,
    focusW: weight,
    projected,
    layout: projected.layout,
    data: mapUniform(projected.layout, 0),
  }
  s.mapCache = next
  return next
}

function mapLayoutFor(s: AdapterState, w: number, h: number): MapCache {
  const W = Math.max(w, 1)
  const H = Math.max(h, 1)
  const now = performance.now()
  if (
    s.cameraMode === 'map' &&
    !s.mapCamMoved &&
    !s.mapFly &&
    (s.mapCamW !== W || s.mapCamH !== H)
  ) {
    const c = s.mapCache
    const overview = c && c.w === W && c.h === H ? c.overview : overviewCamera(W, H)
    s.mapCam = cloneCam(mapHomeCamera(s, overview))
    s.mapCamW = W
    s.mapCamH = H
  }
  return mapFrame(s, W, H, liveCamera(s, now), focusBodyId(s), now)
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
  const next = zoomMapCamera(s.mapCam, factor, m.w, m.h, cursor, m.overview.dist, m.pc)
  const changed = !sameCam(next, s.mapCam)
  s.mapCam = next
  if (!changed) return false
  commitMapCamera(s)
  if (factor < 1) enterZoomedBody(s, m.w, m.h, cursor)
  return true
}

/** A zoom-in that fills the view with one body picks it, like a click (the host travels there). */
function enterZoomedBody(s: AdapterState, w: number, h: number, cursor: [number, number] | null) {
  const now = performance.now()
  if (s.trip || now - s.mapEnterAt < ENTER_COOLDOWN_MS) return
  const body = mapZoomEnterBody(s.mapCam, w, h, cursor, mapMoonWanted(s) ? undefined : 'luna')
  if (!body) return
  s.mapEnterAt = now
  s.emit({ type: 'pick', body, circle: s.geometryApi.bodyScreenCircle(body) })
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
  const next = panMapCamera(s.mapCam, m.w, m.h, from, to, m.pc)
  if (next === s.mapCam) return false
  if (next.target[0] === s.mapCam.target[0] && next.target[2] === s.mapCam.target[2]) return false
  s.mapCam = next
  commitMapCamera(s)
  return true
}

function panInertiaActive(s: AdapterState): boolean {
  return Math.abs(s.mapVelYaw) > 1e-3 || Math.abs(s.mapVelPitch) > 1e-3
}

function stepMapPanInertia(s: AdapterState, dt: number) {
  const yaw0 = s.mapCam.yaw
  const pitch0 = s.mapCam.pitch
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

function updateMapPan(s: AdapterState, dt: number) {
  if (s.mapFly) {
    stepMapFly(s)
    return
  }
  if (s.cameraMode !== 'map') return
  if (s.mapDrag || s.pointers.size > 0) return
  if (s.R.motion === 'reduced') {
    s.mapVelYaw = 0
    s.mapVelPitch = 0
    return
  }
  if (panInertiaActive(s)) stepMapPanInertia(s, dt)
}

function mapState(s: AdapterState, m: MapCache): MapRenderState {
  const sel = s.trip ? s.trip.toBody : s.body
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
    focus: m.focusId && m.focusW > 0 ? { id: m.focusId, w: m.focusW } : undefined,
  }
}

function currentMap(s: AdapterState): MapRenderState {
  return mapState(s, mapLayoutNow(s))
}

/** Map render state for a camera of its own (the FTL trip's frames hold the one it left or lands on). */
function mapStateFor(s: AdapterState, cam: MapCamera, focus: BodyId | null, now: number) {
  const box = canvasBox(s)
  const W = Math.max(box?.w || s.cssW, 1)
  const H = Math.max(box?.h || s.cssH, 1)
  return mapState(s, mapFrame(s, W, H, cam, focus, now))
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
    startFly: (body, from) => startMapFly(s, body, from),
    startMoveIn: (body) => startFlyTo(s, body),
    flyU: () => flyProgress(s),
    liveCamera: (now = performance.now()) => liveCamera(s, now),
    focusBody: () => focusBodyId(s),
    focusWeight: (cam, w, h, now = performance.now()) =>
      focusWeight(s, cam, focusBodyId(s), w, h, now),
    stateFor: (cam, focus, now = performance.now()) => mapStateFor(s, cam, focus, now),
  }
}
