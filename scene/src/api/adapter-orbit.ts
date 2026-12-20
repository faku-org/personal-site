// Orbit camera, arrival approaches and per-scene camera pose of the scene controller.
import {
  approachKind,
  approachPose,
  clamp,
  sceneDefaultOrbit,
  zoomBounds,
  type OrbitPose,
  type ViewProjection,
} from '../camera'
import type { RenderState, SceneId } from '../renderer'
import type { BodyId, ViewInset } from './contract'
import { framed, type AdapterState, type Approach, type Trip } from './adapter-state'
import { SCENE_OF } from './body-scene'
import { cancelIdleCut, isReduced } from './adapter-orbit-idle'
import { createInputApi } from './adapter-orbit-input'
import { MAX_EL, insetAt, measureCss, viewAt } from './adapter-orbit-view'

const APPROACH_MS = 2800
const SUN_APPROACH_MS = 3000
const IDLE_RETURN_MS = 6000

export interface OrbitApi {
  measureCss: () => void
  insetAt: (now: number) => Required<ViewInset>
  viewAt: (now: number, dominant: SceneId) => ViewProjection
  resetOrbit: (id?: SceneId) => void
  resetDistance: (id?: SceneId) => void
  releasePointers: () => void
  cancelIdleCut: () => void
  canOrbit: () => boolean
  applyZoom: (factor: number, now: number) => void
  orbitPoseFor: (id: SceneId) => OrbitPose
  startApproach: (id: SceneId) => void
  finishApproach: () => void
  failApproach: () => void
  attachCamera: (st: RenderState, now: number) => RenderState
  parkPoseOf: (body: BodyId, now: number) => OrbitPose
  updateOrbit: (dt: number, now: number) => void
  onPointerDown: (e: PointerEvent) => void
  onPointerMove: (e: PointerEvent) => void
  onPointerUp: (e: PointerEvent) => void
  onWheel: (e: WheelEvent) => void
  onKeyDown: (e: KeyboardEvent) => void
  onContextMenu: (e: MouseEvent) => void
}

function resetDistance(s: AdapterState, id: SceneId = framed(s)) {
  const dist = sceneDefaultOrbit(id, s.simTime).dist
  s.orbitInput.dist = dist
  s.orbitInput.distTarget = dist
}

function resetOrbit(s: AdapterState, id: SceneId = framed(s)) {
  const o = s.orbitInput
  o.offAz = 0
  o.offEl = 0
  o.velAz = 0
  o.velEl = 0
  o.returning = false
  o.dragging = false
  resetDistance(s, id)
  o.lastInput = -1e9
  cancelIdleCut(s)
}

function orbitPoseFor(s: AdapterState, id: SceneId): OrbitPose {
  const base = sceneDefaultOrbit(id, s.simTime)
  if (id !== framed(s)) return base
  const o = s.orbitInput
  const el = clamp(base.el + o.offEl, -MAX_EL, MAX_EL)
  if (id === 'ftl') return { az: base.az + o.offAz, el, dist: 0 }
  return { az: base.az + o.offAz, el, dist: o.dist }
}

function willApproach(s: AdapterState, t: Trip): boolean {
  if (t.kind !== 'ftl' || t.skipped || isReduced(s) || t.to === 'map') return false
  return approachKind(SCENE_OF[t.toBody]) !== null
}

function startApproach(s: AdapterState, id: SceneId) {
  const kind = approachKind(id)
  if (!kind) return
  const durationMs = id === 'sol' ? SUN_APPROACH_MS : APPROACH_MS
  resetOrbit(s, id)
  const a: Approach = { kind, scene: id, t0: performance.now(), durationMs }
  s.approach = a
  s.emit({ type: 'approach', active: true })
  a.guard = window.setTimeout(() => {
    if (s.approach === a) finishApproach(s)
  }, durationMs + 900)
}

function finishApproach(s: AdapterState) {
  const a = s.approach
  if (!a) return
  s.approach = undefined
  if (a.guard !== undefined) window.clearTimeout(a.guard)
  resetOrbit(s, a.scene)
  s.emit({ type: 'approach', active: false })
  if (isReduced(s)) s.tripApi.renderStillOnce()
}

function failApproach(s: AdapterState) {
  const a = s.approach
  if (!a) return
  s.approach = undefined
  if (a.guard !== undefined) window.clearTimeout(a.guard)
  resetOrbit(s)
  s.emit({ type: 'approach', active: false })
}

function poseForScene(s: AdapterState, id: SceneId): OrbitPose {
  // Only the FTL tunnel keeps a scene camera; every body is seen through the map camera.
  if (id === 'ftl') return s.trip ? sceneDefaultOrbit('ftl', s.simTime) : orbitPoseFor(s, 'ftl')
  return sceneDefaultOrbit(id, s.simTime)
}

/**
 * The orbit pose of a body's view: its old scene's pose, which the parked map camera is built from.
 * The user's orbit and zoom, or the arrival approach, on the body in focus; the default framing (the
 * slow idle drift) otherwise.
 */
function parkPoseOf(s: AdapterState, body: BodyId, now: number): OrbitPose {
  const id = SCENE_OF[body]
  const base = sceneDefaultOrbit(id, s.simTime)
  const t = s.trip
  if (t) {
    // The FTL arrival starts its approach from far out.
    if (t.kind === 'ftl' && t.toBody === body && willApproach(s, t)) {
      return approachPose(approachKind(id) ?? 'orbit', base, 0)
    }
    return base
  }
  if (s.approach && id === s.scene) {
    const a = s.approach
    return approachPose(a.kind, base, clamp((now - a.t0) / a.durationMs, 0, 1))
  }
  return id === s.scene && body === s.body ? orbitPoseFor(s, id) : base
}

/** The camera the map frame is drawn from: the live one, or the one an FTL trip leaves or lands on. */
function mapSource(s: AdapterState, st: RenderState, now: number) {
  const t = s.trip
  if (t && t.kind === 'ftl' && st.a === 'map' && t.fromMap) return t.fromMap
  return { cam: s.mapApi.liveCamera(now), focus: s.mapApi.focusBody() }
}

function attachCamera(s: AdapterState, st: RenderState, now: number): RenderState {
  const ids: SceneId[] = st.b && st.mix > 0 ? [st.a, st.b] : [st.a]
  const orbit: Partial<Record<SceneId, OrbitPose>> = {}
  for (const id of ids) if (id !== 'map') orbit[id] = poseForScene(s, id)
  st.orbit = orbit
  if (ids.includes('map')) {
    const src = mapSource(s, st, now)
    st.map = s.mapApi.stateFor(src.cam, src.focus, now)
  }
  const dominant: SceneId = st.b && st.mix > 0 ? st.b : st.a
  st.view = viewAt(s, now, dominant)
  return st
}

function orbitInertia(s: AdapterState, dt: number, base: OrbitPose) {
  const o = s.orbitInput
  if (s.pointers.size !== 0 || isReduced(s)) return
  if (Math.abs(o.velAz) <= 1e-4 && Math.abs(o.velEl) <= 1e-4) return
  o.offAz += o.velAz * dt
  o.offEl += o.velEl * dt
  o.offEl = clamp(o.offEl, -MAX_EL - base.el, MAX_EL - base.el)
  const decay = Math.exp(-dt / 0.22)
  o.velAz *= decay
  o.velEl *= decay
  if (Math.abs(o.velAz) < 1e-4) o.velAz = 0
  if (Math.abs(o.velEl) < 1e-4) o.velEl = 0
}

function orbitZoom(s: AdapterState, dt: number, now: number, id: SceneId) {
  const o = s.orbitInput
  if (id === 'ftl') {
    o.dist = 0
    o.distTarget = 0
    return
  }
  const bounds = zoomBounds(id, s.cssW, s.cssH, insetAt(s, now))
  o.distTarget = clamp(o.distTarget, bounds.min, bounds.max)
  o.dist = clamp(o.dist, bounds.min, bounds.max)
  if (isReduced(s)) {
    o.dist = o.distTarget
    return
  }
  o.dist += (o.distTarget - o.dist) * (1 - Math.exp(-dt / 0.09))
  if (Math.abs(o.distTarget - o.dist) < 1e-4) o.dist = o.distTarget
}

function idleSnap(s: AdapterState) {
  const o = s.orbitInput
  o.offAz = 0
  o.offEl = 0
  o.velAz = 0
  o.velEl = 0
}

function idleReturnStep(s: AdapterState, dt: number) {
  const o = s.orbitInput
  if (!o.returning) {
    o.returning = true
    o.offAz = o.offAz - Math.round(o.offAz / (2 * Math.PI)) * 2 * Math.PI
    o.velAz = 0
    o.velEl = 0
  }
  const k = 1 - Math.exp(-dt / 0.65)
  o.offAz += (0 - o.offAz) * k
  o.offEl += (0 - o.offEl) * k
  if (Math.abs(o.offAz) < 1e-4) o.offAz = 0
  if (Math.abs(o.offEl) < 1e-4) o.offEl = 0
  if (o.offAz === 0 && o.offEl === 0) o.returning = false
}

function orbitIdle(s: AdapterState, dt: number, now: number) {
  const o = s.orbitInput
  const idle = s.pointers.size === 0 && now - o.lastInput > IDLE_RETURN_MS
  const needsReturn = o.offAz !== 0 || o.offEl !== 0
  if (idle && needsReturn) {
    if (isReduced(s)) idleSnap(s)
    else idleReturnStep(s, dt)
  } else if (!idle) {
    o.returning = false
  }
}

function updateOrbit(s: AdapterState, dt: number, now: number) {
  if (s.approach) {
    if (now - s.approach.t0 >= s.approach.durationMs) finishApproach(s)
    else return
  }
  if (s.trip) return
  const id = framed(s)
  const base = sceneDefaultOrbit(id, s.simTime)
  // Inertia after release.
  orbitInertia(s, dt, base)
  // Zoom + clamp.
  orbitZoom(s, dt, now, id)
  // Idle: ease the orbit angles back into the slow idle drift (cut under reduced motion).
  // The zoom distance persists on the current body.
  orbitIdle(s, dt, now)
}

export function createOrbitApi(s: AdapterState): OrbitApi {
  const input = createInputApi(s)
  return {
    measureCss: () => measureCss(s),
    insetAt: (now) => insetAt(s, now),
    viewAt: (now, dominant) => viewAt(s, now, dominant),
    resetOrbit: (id) => resetOrbit(s, id),
    resetDistance: (id) => resetDistance(s, id),
    releasePointers: input.releasePointers,
    cancelIdleCut: () => cancelIdleCut(s),
    canOrbit: input.canOrbit,
    applyZoom: input.applyZoom,
    orbitPoseFor: (id) => orbitPoseFor(s, id),
    startApproach: (id) => startApproach(s, id),
    finishApproach: () => finishApproach(s),
    failApproach: () => failApproach(s),
    attachCamera: (st, now) => attachCamera(s, st, now),
    parkPoseOf: (body, now) => parkPoseOf(s, body, now),
    updateOrbit: (dt, now) => updateOrbit(s, dt, now),
    onPointerDown: input.onPointerDown,
    onPointerMove: input.onPointerMove,
    onPointerUp: input.onPointerUp,
    onWheel: input.onWheel,
    onKeyDown: input.onKeyDown,
    onContextMenu: input.onContextMenu,
  }
}
