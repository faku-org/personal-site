// System-map state of the scene controller: layout cache, 3D camera, vertical pan, moon reveal
// and hit tests.
import { clamp } from '../camera'
import {
  MAP_PITCH_MAX,
  MAP_YAW_MAX,
  MAP_ZOOM_MAX,
  MAP_ZOOM_MIN,
  layoutMap,
  mapHit,
  mapIndexOf,
  mapUniform,
  projectMap,
  type MapCamera,
} from '../map'
import type { MapRenderState } from '../renderer'
import type { BodyId } from './contract'
import type { AdapterState, MapCache } from './adapter-state'

export interface MapApi {
  moonWanted: () => boolean
  updateMoon: (dt: number) => void
  layoutFor: (w: number, h: number) => MapCache
  setPan: (y: number) => boolean
  pannable: () => boolean
  updatePan: (dt: number) => void
  reveal: (b: BodyId | null) => void
  layoutNow: () => MapCache
  current: () => MapRenderState
  canvasBox: () => { left: number; top: number; w: number; h: number } | null
  hitAt: (x: number, y: number) => BodyId | null
  zoomBy: (factor: number) => boolean
  commitCamera: () => void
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

function camOf(s: AdapterState): MapCamera {
  return {
    yaw: clamp(s.mapYaw, -MAP_YAW_MAX, MAP_YAW_MAX),
    pitch: clamp(s.mapPitch, -MAP_PITCH_MAX, MAP_PITCH_MAX),
    zoom: clamp(s.mapZoom, MAP_ZOOM_MIN, MAP_ZOOM_MAX),
  }
}

function mapLayoutFor(s: AdapterState, w: number, h: number) {
  const cam = camOf(s)
  let c = s.mapCache
  if (!c || c.w !== w || c.h !== h) {
    const base = layoutMap(w, h)
    s.mapPanY = clamp(s.mapPanY, base.panMin, 0)
    const projected = projectMap(base, cam, s.mapPanY, w, h)
    c = {
      w,
      h,
      panY: s.mapPanY,
      yaw: cam.yaw,
      pitch: cam.pitch,
      zoom: cam.zoom,
      base,
      projected,
      layout: projected.layout,
      data: mapUniform(projected.layout, 0),
    }
    s.mapCache = c
    return c
  }
  if (c.panY !== s.mapPanY || c.yaw !== cam.yaw || c.pitch !== cam.pitch || c.zoom !== cam.zoom) {
    s.mapPanY = clamp(s.mapPanY, c.base.panMin, 0)
    const projected = projectMap(c.base, cam, s.mapPanY, w, h)
    c = {
      ...c,
      panY: s.mapPanY,
      yaw: cam.yaw,
      pitch: cam.pitch,
      zoom: cam.zoom,
      projected,
      layout: projected.layout,
      data: mapUniform(projected.layout, 0),
    }
    s.mapCache = c
  }
  return c
}

function noteMapChange(s: AdapterState) {
  s.emit({ type: 'map-pan', y: s.mapPanY })
  if (!s.loop) s.tripApi.renderStillOnce()
}

/** Move the map world to vertical pan y (clamped). True when it moved. */
function setMapPan(s: AdapterState, y: number): boolean {
  const next = clamp(y, mapLayoutNow(s).base.panMin, 0)
  if (Math.abs(next - s.mapPanY) < 0.01) return false
  s.mapPanY = next
  noteMapChange(s)
  return true
}

/** Clamp the map camera / pan (call after direct field edits) and notify listeners. */
function commitMapCamera(s: AdapterState) {
  s.mapYaw = clamp(s.mapYaw, -MAP_YAW_MAX, MAP_YAW_MAX)
  s.mapPitch = clamp(s.mapPitch, -MAP_PITCH_MAX, MAP_PITCH_MAX)
  s.mapZoom = clamp(s.mapZoom, MAP_ZOOM_MIN, MAP_ZOOM_MAX)
  s.mapPanY = clamp(s.mapPanY, mapLayoutNow(s).base.panMin, 0)
  noteMapChange(s)
}

/** Zoom the map view by `factor` (same convention as the orbit camera: factor < 1 zooms in). */
function zoomMapBy(s: AdapterState, factor: number): boolean {
  if (!Number.isFinite(factor) || factor <= 0) return false
  const next = clamp(s.mapZoom / factor, MAP_ZOOM_MIN, MAP_ZOOM_MAX)
  if (Math.abs(next - s.mapZoom) < 1e-4) return false
  s.mapZoom = next
  commitMapCamera(s)
  return true
}

function mapPannable(s: AdapterState) {
  return (
    s.cameraMode === 'map' &&
    !!s.ready &&
    s.R.sceneEnabled &&
    !s.trip &&
    !s.disposed &&
    mapLayoutNow(s).base.panMin < 0
  )
}

function updateMapPan(s: AdapterState, dt: number) {
  if (s.cameraMode !== 'map' || s.mapDrag || s.pointers.size > 0) return
  if (s.R.motion === 'reduced') {
    s.mapPanVel = 0
    s.mapVelYaw = 0
    s.mapVelPitch = 0
    return
  }
  const y0 = s.mapYaw
  const p0 = s.mapPitch
  const pan0 = s.mapPanY
  if (Math.abs(s.mapVelYaw) > 1e-3 || Math.abs(s.mapVelPitch) > 1e-3) {
    s.mapYaw = clamp(s.mapYaw + s.mapVelYaw * dt, -MAP_YAW_MAX, MAP_YAW_MAX)
    s.mapPitch = clamp(s.mapPitch + s.mapVelPitch * dt, -MAP_PITCH_MAX, MAP_PITCH_MAX)
    if (s.mapYaw === -MAP_YAW_MAX || s.mapYaw === MAP_YAW_MAX) s.mapVelYaw = 0
    if (s.mapPitch === -MAP_PITCH_MAX || s.mapPitch === MAP_PITCH_MAX) s.mapVelPitch = 0
    const decay = Math.exp(-dt * 3.6)
    s.mapVelYaw *= decay
    s.mapVelPitch *= decay
    if (Math.abs(s.mapVelYaw) < 1e-3) s.mapVelYaw = 0
    if (Math.abs(s.mapVelPitch) < 1e-3) s.mapVelPitch = 0
  }
  if (Math.abs(s.mapPanVel) >= 4) {
    const min = mapLayoutNow(s).base.panMin
    const next = clamp(s.mapPanY + s.mapPanVel * dt, min, 0)
    if (Math.abs(next - s.mapPanY) > 0.01) {
      s.mapPanY = next
      s.mapPanVel *= Math.exp(-dt * 3.2)
    } else {
      s.mapPanVel = 0
    }
  }
  if (s.mapYaw !== y0 || s.mapPitch !== p0 || Math.abs(s.mapPanY - pan0) > 0.01) {
    s.emit({ type: 'map-pan', y: s.mapPanY })
    if (!s.loop) s.tripApi.renderStillOnce()
  }
}

/** Scroll the map so a body sits in the band between the top bar and the route strip. */
function revealOnMap(s: AdapterState, b: BodyId | null) {
  if (!b) return
  const box = canvasBox(s)
  const w = box?.w || s.cssW
  const h = box?.h || s.cssH
  const current = mapLayoutFor(s, w, h)
  if (current.base.panMin >= 0) return
  const mb = current.layout.bodies.find((x) => x.id === b)
  if (!mb) return
  const top = 96
  const bottom = current.base.h - 240
  if (mb.y - mb.r >= top && mb.y + mb.r <= bottom) return
  s.mapPanVel = 0
  const cam = camOf(s)
  const target = (top + bottom) / 2
  // CSS px on screen per CSS px of world pan at the map centre (zoom * foreshortening).
  const kY = Math.max(cam.zoom * Math.cos(cam.pitch), 0.25)
  let pan = clamp(s.mapPanY + (target - mb.y) / kY, current.base.panMin, 0)
  const proj = projectMap(current.base, cam, pan, w, h)
  const mb2 = proj.layout.bodies.find((x) => x.id === b)
  if (mb2) pan = clamp(pan + (target - mb2.y) / kY, current.base.panMin, 0)
  setMapPan(s, pan)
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

function mapLayoutNow(s: AdapterState) {
  const box = canvasBox(s)
  return mapLayoutFor(s, box?.w || s.cssW, box?.h || s.cssH)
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
    setPan: (y) => setMapPan(s, y),
    pannable: () => mapPannable(s),
    updatePan: (dt) => updateMapPan(s, dt),
    reveal: (b) => revealOnMap(s, b),
    layoutNow: () => mapLayoutNow(s),
    current: () => currentMap(s),
    canvasBox: () => canvasBox(s),
    hitAt: (x, y) => mapHitAt(s, x, y),
    zoomBy: (factor) => zoomMapBy(s, factor),
    commitCamera: () => commitMapCamera(s),
  }
}
