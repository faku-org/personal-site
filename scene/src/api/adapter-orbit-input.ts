// Pointer, wheel and keyboard input for the orbit camera and the system map pan.
import { clamp, sceneDefaultOrbit, zoomBounds } from '../camera'
import { framed, type AdapterState } from './adapter-state'
import { cancelIdleCut, isReduced, noteInput, scheduleIdleCut } from './adapter-orbit-idle'
import { MAX_EL, insetAt, measureCss } from './adapter-orbit-view'

const ZOOM_OUT_TO_MAP = 0.45
const ZOOM_OUT_RESET_MS = 700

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
  cancelIdleCut(s)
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
  s.overZoomT = now
  s.overZoom += Math.log(factor)
  if (s.overZoom < ZOOM_OUT_TO_MAP) return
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
  const bounds = zoomBounds(id, s.cssW, s.cssH, insetAt(s, now))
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
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (s.cameraMode === 'map') {
    // Map: one finger / the mouse drags the world (portrait); a tap still picks (click).
    if (s.mapDrag || !s.mapApi.pannable()) return
    s.mapDrag = { id: e.pointerId, y: e.clientY, t: performance.now(), moved: 0 }
    s.mapPanVel = 0
    s.dragged = false
    capturePointer(canvas, e.pointerId)
    return
  }
  if (!orbitInputAllowed(s)) return
  startPointer(s, e, canvas)
}

function moveMapDrag(s: AdapterState, e: PointerEvent): boolean {
  if (!s.mapDrag || e.pointerId !== s.mapDrag.id) return false
  const now = performance.now()
  const dy = e.clientY - s.mapDrag.y
  const dt = Math.max((now - s.mapDrag.t) / 1000, 1e-3)
  s.mapDrag.y = e.clientY
  s.mapDrag.t = now
  s.mapDrag.moved += Math.abs(dy)
  if (s.mapDrag.moved > 6) s.dragged = true
  s.mapApi.setPan(s.mapPanY + dy)
  s.mapPanVel = s.mapPanVel * 0.5 + clamp(dy / dt, -4000, 4000) * 0.5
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
  if (moveMapDrag(s, e)) return
  if (!s.pointers.has(e.pointerId)) return
  if (!orbitInputAllowed(s)) {
    releasePointers(s)
    return
  }
  moveDrag(s, e, performance.now())
}

function endMapDrag(s: AdapterState, e: PointerEvent): boolean {
  if (!s.mapDrag || e.pointerId !== s.mapDrag.id) return false
  const stale = performance.now() - s.mapDrag.t > 90
  s.mapDrag = null
  releaseCapture(s.canvas, e.pointerId)
  if (s.dragged) s.suppressPickUntil = performance.now() + 250
  if (stale || isReduced(s)) s.mapPanVel = 0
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
  if (endMapDrag(s, e)) return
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
    if (!s.mapApi.pannable()) return
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
    s.mapPanVel = 0
    s.mapApi.setPan(s.mapPanY - clamp(e.deltaY * unit, -400, 400))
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

function onKeyDown(s: AdapterState, e: KeyboardEvent) {
  let factor: number
  if (e.key === '+' || e.key === '=') factor = 0.85
  else if (e.key === '-' || e.key === '_') factor = 1 / 0.85
  else return
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (editableTarget(e.target) || editableTarget(document.activeElement)) return
  if (!orbitInputAllowed(s) || framed(s) === 'ftl') return
  applyZoom(s, factor, performance.now())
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
  }
}
