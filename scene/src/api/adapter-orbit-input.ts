// Pointer, wheel and keyboard input for the orbit camera and the system map camera.
import { clamp, sceneDefaultOrbit, zoomBounds } from '../camera'
import { MAP_PITCH_MAX, MAP_PITCH_MIN } from '../map'
import { framed, type AdapterState } from './adapter-state'
import { cancelIdleCut, isReduced, noteInput, scheduleIdleCut } from './adapter-orbit-idle'
import { MAX_EL, measureCss } from './adapter-orbit-view'

const ZOOM_OUT_TO_MAP = 0.45
const ZOOM_OUT_RESET_MS = 700
// Bounds of the scroll speed handed to the pull-back (log-distance per second).
const PULL_SPEED_MIN = 0.6
const PULL_SPEED_MAX = 2.4
// Map drag sensitivity (radians per CSS px).
const MAP_YAW_SENS = 0.005
const MAP_PITCH_SENS = 0.004

function releaseCapture(canvas: HTMLCanvasElement | undefined, id: number) {
  if (!canvas) return
  try {
    canvas.releasePointerCapture(id)
  } catch {
    // already released
  }
}

function capturePointer(canvas: HTMLCanvasElement, id: number) {
  try {
    canvas.setPointerCapture(id)
  } catch {
    // capture may be unavailable
  }
}

function releasePointers(s: AdapterState) {
  s.mapDrag = null
  if (s.canvas) {
    for (const id of s.pointers.keys()) releaseCapture(s.canvas, id)
  }
  s.pointers.clear()
  s.orbitInput.dragging = false
  s.dragLast = null
  s.pinchPrev = 0
  s.orbitInput.velAz = 0
  s.orbitInput.velEl = 0
  s.mapVelYaw = 0
  s.mapVelPitch = 0
  cancelIdleCut(s)
}

function mapInputAllowed(s: AdapterState): boolean {
  return !!s.ready && s.R.sceneEnabled && !s.trip && !s.disposed
}

function orbitInputAllowed(s: AdapterState): boolean {
  return (
    !!s.ready &&
    s.R.sceneEnabled &&
    !s.trip &&
    !s.approach &&
    !s.paused &&
    !s.disposed &&
    s.cameraMode !== 'map'
  )
}

function pointerDistance(s: AdapterState) {
  const ps = [...s.pointers.values()]
  if (ps.length < 2) return 0
  return Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y)
}

function pointerCentroid(s: AdapterState) {
  const ps = [...s.pointers.values()]
  if (ps.length === 0) return { x: 0, y: 0 }
  let x = 0
  let y = 0
  for (const p of ps) {
    x += p.x
    y += p.y
  }
  return { x: x / ps.length, y: y / ps.length }
}

function applyDrag(s: AdapterState, dx: number, dy: number, dt: number, now: number) {
  const id = framed(s)
  const o = s.orbitInput
  const sens = 2.6 / Math.max(320, Math.min(s.cssW, s.cssH))
  const dAz = -dx * sens
  const dEl = dy * sens
  o.offAz += dAz
  o.offEl += dEl
  const base = sceneDefaultOrbit(id, s.simTime)
  o.offEl = clamp(o.offEl, -MAX_EL - base.el, MAX_EL - base.el)
  if (dt > 0.001) {
    o.velAz = o.velAz * 0.5 + clamp(dAz / dt, -8, 8) * 0.5
    o.velEl = o.velEl * 0.5 + clamp(dEl / dt, -8, 8) * 0.5
  }
  noteInput(s, now)
  if (isReduced(s)) s.tripApi.renderStillOnce()
}

// Scrolling far out of a body: once the camera sits at its far limit, more zoom-out accumulates and
// past ZOOM_OUT_TO_MAP the view crossfades to the system map (wheel, trackpad pinch, touch pinch
// and the '-' key all come through applyZoom). Zooming in or pausing resets it.
function pushOut(s: AdapterState, factor: number, now: number, atLimit: boolean) {
  if (factor <= 1 || !atLimit) {
    s.overZoom = 0
    return
  }
  if (now - s.overZoomT > ZOOM_OUT_RESET_MS) s.overZoom = 0
  if (s.overZoom === 0) s.overZoomT0 = now
  s.overZoomT = now
  s.overZoom += Math.log(factor)
  if (s.overZoom < ZOOM_OUT_TO_MAP) return
  // The pull-back leaves at the speed the scroll had (log-distance per second), so it reads as the
  // same movement carrying on instead of a new one starting.
  const burstS = Math.max((now - s.overZoomT0) / 1000, 0.15)
  s.mapFlyV0 = clamp(s.overZoom / burstS, PULL_SPEED_MIN, PULL_SPEED_MAX)
  s.overZoom = 0
  releasePointers(s)
  s.controller.setCameraMode('map')
}

function applyZoom(s: AdapterState, factor: number, now: number) {
  const id = framed(s)
  if (id === 'ftl') {
    // Salto has no zoom: pushing out goes straight toward the map.
    pushOut(s, factor, now, true)
    return
  }
  measureCss(s)
  const bounds = zoomBounds(id)
  const o = s.orbitInput
  const atLimit = o.distTarget >= bounds.max * 0.999 && o.dist >= bounds.max * 0.96
  o.distTarget = clamp(o.distTarget * factor, bounds.min, bounds.max)
  pushOut(s, factor, now, atLimit)
  if (s.cameraMode === 'map') return
  noteInput(s, now)
  if (isReduced(s)) {
    o.dist = o.distTarget
    scheduleIdleCut(s)
    s.tripApi.renderStillOnce()
  }
}

function startPointer(s: AdapterState, e: PointerEvent, canvas: HTMLCanvasElement) {
  measureCss(s)
  s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  capturePointer(canvas, e.pointerId)
  const now = performance.now()
  s.dragged = false
  const o = s.orbitInput
  if (s.pointers.size === 1) {
    s.dragLast = { x: e.clientX, y: e.clientY, t: now }
    o.dragging = true
    o.velAz = 0
    o.velEl = 0
    noteInput(s, now)
  } else if (s.pointers.size === 2) {
    o.dragging = false
    s.dragLast = null
    s.pinchPrev = pointerDistance(s)
    o.velAz = 0
    o.velEl = 0
    noteInput(s, now)
  }
}

function onPointerDown(s: AdapterState, e: PointerEvent) {
  const canvas = s.canvas
  if (!canvas) return
  if (s.cameraMode === 'map') {
    // Map: left drag rotates, right/middle or Shift+left grab-pans, two fingers pan + zoom.
    if (!mapInputAllowed(s)) return
    s.mapApi.cancelFly()
    capturePointer(canvas, e.pointerId)
    s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (s.pointers.size === 1) {
      const pan = e.button === 1 || e.button === 2 || (e.button === 0 && e.shiftKey)
      s.mapDrag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        moved: 0,
        mode: pan ? 'pan' : 'rotate',
      }
      s.mapVelYaw = 0
      s.mapVelPitch = 0
      s.dragged = false
    } else {
      // Second finger: pinch zoom + centroid pan, cancel the single-pointer drag.
      s.mapDrag = null
      s.pinchPrev = pointerDistance(s)
      s.dragged = true
    }
    return
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (!orbitInputAllowed(s)) return
  startPointer(s, e, canvas)
}

function moveMapPinch(s: AdapterState, e: PointerEvent) {
  const from = pointerCentroid(s)
  const d0 = pointerDistance(s)
  s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  const to = pointerCentroid(s)
  const d1 = pointerDistance(s)
  if (Math.hypot(to.x - from.x, to.y - from.y) > 1e-3) {
    s.mapApi.pan(from.x, from.y, to.x, to.y)
  }
  if (d0 > 1 && d1 > 1 && Math.abs(d0 - d1) > 1e-3) s.mapApi.zoomBy(d0 / d1, to.x, to.y)
  s.pinchPrev = d1
}

function moveMapDrag(s: AdapterState, e: PointerEvent, now: number) {
  const d = s.mapDrag
  s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (!d || e.pointerId !== d.id) return
  const dx = e.clientX - d.x
  const dy = e.clientY - d.y
  const dt = Math.max((now - d.t) / 1000, 1e-3)
  const px = d.x
  const py = d.y
  d.x = e.clientX
  d.y = e.clientY
  d.t = now
  d.moved += Math.hypot(dx, dy)
  if (d.moved > 6) s.dragged = true
  if (dx === 0 && dy === 0) return
  if (d.mode === 'pan') {
    s.mapApi.pan(px, py, e.clientX, e.clientY)
    return
  }
  // Horizontal drag turns the map around its vertical axis; vertical drag tilts it.
  const dYaw = -dx * MAP_YAW_SENS
  const dPitch = dy * MAP_PITCH_SENS
  s.mapCam.yaw += dYaw
  s.mapCam.pitch = clamp(s.mapCam.pitch + dPitch, MAP_PITCH_MIN, MAP_PITCH_MAX)
  if (dt > 0.001) {
    s.mapVelYaw = s.mapVelYaw * 0.5 + clamp(dYaw / dt, -8, 8) * 0.5
    s.mapVelPitch = s.mapVelPitch * 0.5 + clamp(dPitch / dt, -8, 8) * 0.5
  }
  s.mapApi.commitCamera()
}

function moveMapPointer(s: AdapterState, e: PointerEvent): boolean {
  if (!s.pointers.has(e.pointerId)) return false
  const now = performance.now()
  if (s.pointers.size >= 2) {
    moveMapPinch(s, e)
    return true
  }
  moveMapDrag(s, e, now)
  return true
}

function moveDrag(s: AdapterState, e: PointerEvent, now: number) {
  const nx = e.clientX
  const ny = e.clientY
  s.pointers.set(e.pointerId, { x: nx, y: ny })
  const o = s.orbitInput
  if (s.pointers.size === 1 && o.dragging && s.dragLast) {
    const dx = nx - s.dragLast.x
    const dy = ny - s.dragLast.y
    const dt = (now - s.dragLast.t) / 1000
    s.dragLast = { x: nx, y: ny, t: now }
    if (dx !== 0 || dy !== 0) s.dragged = true
    applyDrag(s, dx, dy, dt, now)
  } else if (s.pointers.size >= 2) {
    const nd = pointerDistance(s)
    if (s.pinchPrev > 1 && nd > 1) applyZoom(s, s.pinchPrev / nd, now)
    s.pinchPrev = nd
  }
}

function onPointerMove(s: AdapterState, e: PointerEvent) {
  if (s.cameraMode === 'map') {
    moveMapPointer(s, e)
    return
  }
  if (!s.pointers.has(e.pointerId)) return
  if (!orbitInputAllowed(s)) {
    releasePointers(s)
    return
  }
  moveDrag(s, e, performance.now())
}

function finishMapDrag(s: AdapterState, pointerId: number, now: number) {
  const d = s.mapDrag
  if (!d || d.id !== pointerId) return
  const stale = now - d.t > 90
  s.mapDrag = null
  if (s.dragged) s.suppressPickUntil = now + 250
  if (stale || isReduced(s) || d.mode === 'pan') {
    s.mapVelYaw = 0
    s.mapVelPitch = 0
  }
}

function carryMapPinch(s: AdapterState, now: number) {
  if (s.pointers.size === 1 && !s.mapDrag) {
    // One finger lifted from a pinch: continue dragging with the remaining finger.
    const [id, p] = [...s.pointers.entries()][0]!
    s.mapDrag = { id, x: p.x, y: p.y, t: now, moved: 7, mode: 'rotate' }
    s.pinchPrev = 0
    s.mapVelYaw = 0
    s.mapVelPitch = 0
  } else if (s.pointers.size === 0) {
    s.mapDrag = null
    s.pinchPrev = 0
  } else if (s.pointers.size >= 2) {
    s.pinchPrev = pointerDistance(s)
  }
}

function endMapPointer(s: AdapterState, e: PointerEvent): boolean {
  if (s.cameraMode !== 'map' || !s.pointers.has(e.pointerId)) return false
  const now = performance.now()
  s.pointers.delete(e.pointerId)
  releaseCapture(s.canvas, e.pointerId)
  finishMapDrag(s, e.pointerId, now)
  carryMapPinch(s, now)
  return true
}

function endLastPointer(s: AdapterState, now: number) {
  const o = s.orbitInput
  const wasDragging = o.dragging
  const lastT = s.dragLast?.t ?? now
  o.dragging = false
  s.dragLast = null
  s.pinchPrev = 0
  if (s.dragged) s.suppressPickUntil = now + 250
  if (wasDragging) releaseDragInertia(s, now, lastT)
  else {
    noteInput(s, now)
    if (isReduced(s)) scheduleIdleCut(s)
  }
}

function releaseDragInertia(s: AdapterState, now: number, lastT: number) {
  const o = s.orbitInput
  noteInput(s, now)
  if (!isReduced(s) && now - lastT <= 120) {
    o.velAz *= 0.35
    o.velEl *= 0.35
    return
  }
  o.velAz = 0
  o.velEl = 0
  if (isReduced(s)) scheduleIdleCut(s)
}

function toSinglePointer(s: AdapterState, now: number) {
  const p = [...s.pointers.values()][0]!
  const o = s.orbitInput
  s.dragLast = { x: p.x, y: p.y, t: now }
  o.dragging = true
  o.velAz = 0
  o.velEl = 0
  s.pinchPrev = 0
  noteInput(s, now)
}

function onPointerUp(s: AdapterState, e: PointerEvent) {
  if (endMapPointer(s, e)) return
  if (!s.pointers.has(e.pointerId)) return
  s.pointers.delete(e.pointerId)
  releaseCapture(s.canvas, e.pointerId)
  const now = performance.now()
  if (s.pointers.size === 0) endLastPointer(s, now)
  else if (s.pointers.size === 1) toSinglePointer(s, now)
}

function onWheel(s: AdapterState, e: WheelEvent) {
  e.preventDefault()
  if (s.cameraMode === 'map') {
    if (!mapInputAllowed(s)) return
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
    const dy = clamp(e.deltaY * unit, -400, 400)
    s.mapApi.zoomBy(Math.exp(dy * 0.0012), e.clientX, e.clientY)
    return
  }
  if (!orbitInputAllowed(s)) return
  if (framed(s) === 'ftl') return
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
  const dy = clamp(e.deltaY * unit, -400, 400)
  applyZoom(s, Math.exp(dy * 0.0012), performance.now())
}

function editableTarget(el: EventTarget | null) {
  return (
    el instanceof HTMLElement &&
    (el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable)
  )
}

// Zoom keys: '+'/'=' zoom in, '-'/'_' zoom out by the inverse step.
const KEY_ZOOM_FACTOR: Record<string, number> = {
  '+': 0.85,
  '=': 0.85,
  '-': 1 / 0.85,
  _: 1 / 0.85,
}

function zoomFromKey(s: AdapterState, factor: number) {
  if (s.cameraMode === 'map') {
    if (!mapInputAllowed(s)) return
    s.mapApi.zoomBy(factor)
    return
  }
  if (!orbitInputAllowed(s) || framed(s) === 'ftl') return
  applyZoom(s, factor, performance.now())
}

function onKeyDown(s: AdapterState, e: KeyboardEvent) {
  if (!Object.hasOwn(KEY_ZOOM_FACTOR, e.key)) return
  const factor = KEY_ZOOM_FACTOR[e.key]!
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (editableTarget(e.target) || editableTarget(document.activeElement)) return
  zoomFromKey(s, factor)
}

export function createInputApi(s: AdapterState) {
  return {
    releasePointers: () => releasePointers(s),
    canOrbit: () => orbitInputAllowed(s),
    applyZoom: (factor: number, now: number) => applyZoom(s, factor, now),
    onPointerDown: (e: PointerEvent) => onPointerDown(s, e),
    onPointerMove: (e: PointerEvent) => onPointerMove(s, e),
    onPointerUp: (e: PointerEvent) => onPointerUp(s, e),
    onWheel: (e: WheelEvent) => onWheel(s, e),
    onKeyDown: (e: KeyboardEvent) => onKeyDown(s, e),
    onContextMenu: (e: MouseEvent) => {
      if (s.cameraMode === 'map') e.preventDefault()
    },
  }
}
