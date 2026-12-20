// System-map state of the scene controller: layout cache, vertical pan, moon reveal and hit tests.
import { clamp } from '../camera'
import { layoutMap, mapHit, mapIndexOf, mapUniform } from '../map'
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
  current: () => {
    data: Float32Array<ArrayBuffer>
    selected: number
    highlight: number
    moon: number
  }
  canvasBox: () => { left: number; top: number; w: number; h: number } | null
  hitAt: (x: number, y: number) => BodyId | null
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

function mapLayoutFor(s: AdapterState, w: number, h: number) {
  if (!s.mapCache || s.mapCache.w !== w || s.mapCache.h !== h) {
    const layout = layoutMap(w, h)
    s.mapPanY = clamp(s.mapPanY, layout.panMin, 0)
    s.mapCache = { w, h, panY: s.mapPanY, layout, data: mapUniform(layout, s.mapPanY) }
  } else if (s.mapCache.panY !== s.mapPanY) {
    s.mapCache = {
      ...s.mapCache,
      panY: s.mapPanY,
      data: mapUniform(s.mapCache.layout, s.mapPanY),
    }
  }
  return s.mapCache
}

/** Move the map world to vertical pan y (clamped). True when it moved. */
function setMapPan(s: AdapterState, y: number): boolean {
  const next = clamp(y, mapLayoutNow(s).layout.panMin, 0)
  if (Math.abs(next - s.mapPanY) < 0.01) return false
  s.mapPanY = next
  s.emit({ type: 'map-pan', y: s.mapPanY })
  if (!s.loop) s.tripApi.renderStillOnce()
  return true
}

function mapPannable(s: AdapterState) {
  return (
    s.cameraMode === 'map' &&
    !!s.ready &&
    s.R.sceneEnabled &&
    !s.trip &&
    !s.disposed &&
    mapLayoutNow(s).layout.panMin < 0
  )
}

function updateMapPan(s: AdapterState, dt: number) {
  if (s.mapDrag || s.cameraMode !== 'map') return
  if (Math.abs(s.mapPanVel) < 4) {
    s.mapPanVel = 0
    return
  }
  const moved = setMapPan(s, s.mapPanY + s.mapPanVel * dt)
  s.mapPanVel = moved ? s.mapPanVel * Math.exp(-dt * 3.2) : 0
}

/** Scroll the map so a body sits in the band between the top bar and the route strip. */
function revealOnMap(s: AdapterState, b: BodyId | null) {
  if (!b) return
  const L = mapLayoutNow(s).layout
  if (L.panMin >= 0) return
  const mb = L.bodies.find((x) => x.id === b)
  if (!mb) return
  const top = 96
  const bottom = L.h - 240
  const y = mb.y + s.mapPanY
  if (y - mb.r >= top && y + mb.r <= bottom) return
  s.mapPanVel = 0
  setMapPan(s, (top + bottom) / 2 - mb.y)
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

function currentMap(s: AdapterState) {
  const sel = s.trip ? s.trip.toBody : s.body
  return {
    data: mapLayoutNow(s).data,
    selected: mapIndexOf(sel),
    highlight: mapIndexOf(s.mapHighlight),
    moon: s.loop ? s.mapMoon : mapMoonWanted(s) ? 1 : 0,
  }
}

// Map body under client coordinates (live map only, like the labels and the shader discs).
function mapHitAt(s: AdapterState, x: number, y: number): BodyId | null {
  const box = canvasBox(s)
  if (!box || box.w === 0 || box.h === 0 || s.trip || !s.ready || !s.R.sceneEnabled) return null
  const m = mapLayoutFor(s, box.w, box.h)
  const skip = mapMoonWanted(s) ? undefined : 'luna'
  return mapHit(m.layout, x - box.left, y - box.top, m.panY, skip)?.id ?? null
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
  }
}
