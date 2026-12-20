// Trips (FTL jumps, crossfades, cuts), frame loop and still frames of the scene controller.
import * as vgpu from 'vgpu'
import { approachKind, approachPose, clamp, sceneDefaultOrbit, type OrbitPose } from '../camera'
import type { RenderState, SceneId } from '../renderer'
import { ADAPT_TAU, BASE_JUMP_S, FADE_S, STILL_TIME, adaptDelta, bump, smooth } from '../timeline'
import type { BodyId, TravelMode, TravelOptions } from './contract'
import { SCENE_OF } from './body-scene'
import { framed, type AdapterState, type Trip } from './adapter-state'

const CSS_FADE_MS = 420
const CUT_MS = 400
const DEFAULT_TRIP_MS = 6500
const DEFAULT_ARRIVAL_MS = 3400
const CAM_FADE_S = 0.6
const ADAPT_AT = 1.9
const CRUISE_AT = 1.0

export interface TripApi {
  finishTrip: (skipped: boolean) => void
  flushArrival: () => void
  startTrip: (
    to: BodyId,
    o: TravelOptions | undefined,
    arrival: boolean,
    force?: TravelMode,
  ) => Promise<void>
  skipTravel: () => void
  renderStillOnce: () => void
  startLoop: () => void
  stopLoop: () => void
  stateAt: (dt: number, now?: number) => RenderState
}

function isReduced(s: AdapterState) {
  return s.R.motion === 'reduced'
}

function adaptTo(s: AdapterState, from: SceneId, to: SceneId) {
  s.adaptEV = adaptDelta(from, to)
}

function finishTrip(s: AdapterState, skipped: boolean) {
  const t = s.trip
  if (!t) return
  s.trip = undefined
  // A trip into the map (the first-visit arrival) lands on the map; the body is still the stop.
  s.scene = SCENE_OF[t.toBody]
  s.body = t.toBody
  s.phase = 'idle'
  const doApproach =
    t.kind === 'ftl' &&
    !skipped &&
    !t.skipped &&
    !isReduced(s) &&
    s.cameraMode !== 'map' &&
    approachKind(t.to) !== null
  s.orbitApi.resetOrbit(s.scene)
  s.emit({ type: 'travel-end', at: s.body, skipped: skipped || t.skipped })
  for (const d of t.done) d()
  if (s.queued) {
    const q = s.queued
    s.queued = undefined
    void startTrip(s, q.body, q.opts, false).then(() => q.done.forEach((d) => d()))
    return
  }
  if (doApproach) s.orbitApi.startApproach(t.to)
}

function travelMode(s: AdapterState): TravelMode {
  if (!s.ready || !s.R.sceneEnabled) return 'cut'
  if (s.R.skipTravel) return 'fade'
  return 'ftl'
}

// A trip that cannot finish in the frame loop (paused, hidden tab) still ends on time.
function guard(s: AdapterState, t: Trip) {
  window.setTimeout(
    () => {
      if (s.trip === t) finishTrip(s, false)
    },
    t.total * 1000 + 500,
  )
}

interface TripArgs {
  to: BodyId
  o?: TravelOptions
  arrival: boolean
  from: BodyId
  fromScene: SceneId
  toScene: SceneId
  done: () => void
}

function fadeDurationMs(s: AdapterState, o: TravelOptions | undefined, mode: TravelMode) {
  if (o?.instant) return 0
  if (mode === 'cut') return CUT_MS
  return isReduced(s) ? CSS_FADE_MS : FADE_S * 1000
}

function startReducedFade(s: AdapterState) {
  // Reduced motion: CSS fade of the canvas around one still frame.
  if (s.canvas) {
    s.canvas.style.transition = `opacity ${CSS_FADE_MS / 2}ms linear`
    s.canvas.style.opacity = '0'
  }
  window.clearTimeout(s.fadeTimer)
  s.fadeTimer = window.setTimeout(() => {
    finishTrip(s, false)
    renderStillOnce(s)
    if (s.canvas) s.canvas.style.opacity = ''
  }, CSS_FADE_MS / 2)
}

function startFadeTrip(s: AdapterState, a: TripArgs, mode: TravelMode) {
  const ms = fadeDurationMs(s, a.o, mode)
  s.phase = 'traveling'
  s.emit({ type: 'travel-start', from: a.from, to: a.to, mode, durationMs: ms, arrival: a.arrival })
  const trip: Trip = {
    kind: 'fade',
    t0: performance.now(),
    from: a.fromScene,
    to: a.toScene,
    toBody: a.to,
    total: ms / 1000,
    arrival: a.arrival,
    adapted: true,
    skipped: false,
    done: [a.done],
  }
  s.trip = trip
  guard(s, trip)
  if (mode === 'cut' || !s.renderer) {
    window.setTimeout(() => finishTrip(s, false), ms)
    return
  }
  if (isReduced(s)) {
    startReducedFade(s)
    return
  }
  adaptTo(s, a.fromScene, a.toScene)
}

function tripTotalSeconds(o: TravelOptions | undefined, arrival: boolean) {
  const dflt = arrival ? DEFAULT_ARRIVAL_MS : DEFAULT_TRIP_MS
  return Math.max(BASE_JUMP_S, (o?.durationMs ?? dflt) / 1000)
}

function startFtlTrip(s: AdapterState, a: TripArgs, mode: TravelMode) {
  const total = tripTotalSeconds(a.o, a.arrival)
  s.phase = 'traveling'
  s.emit({
    type: 'travel-start',
    from: a.from,
    to: a.to,
    mode,
    durationMs: total * 1000,
    arrival: a.arrival,
  })
  const now = performance.now()
  const trip: Trip = {
    kind: 'ftl',
    // The arrival starts inside the bubble, already at cruise.
    t0: a.arrival ? now - CRUISE_AT * 1000 : now,
    from: a.arrival ? 'ftl' : a.fromScene,
    to: a.toScene,
    toBody: a.to,
    total: a.arrival ? total + CRUISE_AT : total,
    arrival: a.arrival,
    adapted: false,
    skipped: false,
    done: [a.done],
  }
  s.trip = trip
  guard(s, trip)
  if (a.arrival) s.scene = 'ftl'
}

function tripScene(s: AdapterState, to: BodyId, arrival: boolean): SceneId {
  // The first-visit arrival on the map exits the FTL bubble straight into the map (crossfade),
  // not into the stop's body and then a cut to the map.
  return arrival && s.cameraMode === 'map' ? 'map' : SCENE_OF[to]
}

function leaveMapForTrip(s: AdapterState, arrival: boolean) {
  // A trip leaves the map: the camera follows the ship to the destination.
  if (arrival || s.cameraMode !== 'map') return
  s.cameraMode = 'focus'
  s.emit({ type: 'camera', mode: s.cameraMode })
}

function tripMode(o: TravelOptions | undefined, force: TravelMode | undefined, live: TravelMode) {
  if (o?.instant) return 'cut' as TravelMode
  return force && live !== 'cut' ? force : live
}

function startTrip(
  s: AdapterState,
  to: BodyId,
  o: TravelOptions | undefined,
  arrival: boolean,
  force?: TravelMode,
): Promise<void> {
  return new Promise<void>((done) => {
    const from = s.body
    const fromScene = framed(s)
    const toScene = tripScene(s, to, arrival)
    const mode = tripMode(o, force, travelMode(s))
    void s.ensureTextures(SCENE_OF[to])
    s.orbitApi.failApproach()
    s.orbitApi.releasePointers()
    leaveMapForTrip(s, arrival)
    if (to === from && fromScene === toScene && !arrival) {
      done()
      return
    }
    // Leaving for another body drops the accumulated zoom (cut; approaches reset via resetOrbit too).
    s.orbitApi.resetDistance(fromScene)
    const a: TripArgs = { to, o, arrival, from, fromScene, toScene, done }
    if (mode === 'cut' || mode === 'fade') startFadeTrip(s, a, mode)
    else startFtlTrip(s, a, mode)
  })
}

function flushArrival(s: AdapterState) {
  const p = s.pendingArrival
  if (!p) return
  s.pendingArrival = undefined
  void startTrip(s, p.body, p.opts, true).then(() => p.done.forEach((d) => d()))
}

// Remaps trip time onto the tuned 2.5 s curve, holding the cruise for longer trips.
function curveTime(t: Trip, u: number) {
  const hold = Math.max(0, t.total - BASE_JUMP_S)
  if (u <= CRUISE_AT) return u
  if (u < CRUISE_AT + hold) return CRUISE_AT
  return u - hold
}

function baseState(s: AdapterState, dt: number): RenderState {
  s.adaptEV *= Math.exp(-dt / ADAPT_TAU)
  const pulsar = s.store.get().pulsar
  return {
    time: s.simTime,
    dt,
    a: framed(s),
    mix: 0,
    flash: 0,
    velocity: 0,
    fovDeg: 70,
    scroll: s.scroll,
    adaptEV: s.adaptEV,
    starK: pulsar.tempK,
    pulsar,
    css: [s.cssW, s.cssH],
  }
}

function applyCamFade(s: AdapterState, st: RenderState, now: number) {
  if (s.trip || !s.camFade || !s.renderer || isReduced(s)) return
  const u = (now - s.camFade.t0) / 1000
  if (u >= CAM_FADE_S || s.camFade.from === framed(s)) {
    s.camFade = undefined
    return
  }
  st.a = s.camFade.from
  st.b = framed(s)
  st.mix = smooth(0, CAM_FADE_S, u)
}

function applyFtlFields(s: AdapterState, st: RenderState, t: Trip, c: number) {
  const up = smooth(0, 0.9, c) ** 3
  const down = 1 - (1 - smooth(1.6, BASE_JUMP_S, c)) ** 3
  st.velocity = Math.max(c < 1.6 ? up : 1 - down, 0)
  st.fovDeg = 70 + 25 * st.velocity + 14 * bump(c, 0.25, 0.22) - 8 * bump(c, 2.35, 0.2)
  st.flash = bump(c, 2.3, 0.12)
  if (t.from !== 'ftl') {
    st.a = t.from
    st.b = 'ftl'
    st.mix = smooth(0.1, 0.7, c)
    if (c > 0.7) {
      st.a = 'ftl'
      st.b = t.to
      st.mix = smooth(1.9, 2.4, c)
    }
  } else {
    st.a = 'ftl'
    st.b = t.to
    st.mix = smooth(1.9, 2.4, c)
  }
  if (t.to === 'ftl') st.b = undefined
  if (!t.adapted && c >= ADAPT_AT) {
    t.adapted = true
    adaptTo(s, 'ftl', t.to)
  }
}

function stateAt(s: AdapterState, dt: number, now = performance.now()): RenderState {
  const st = baseState(s, dt)
  const t = s.trip
  applyCamFade(s, st, now)
  if (!t || !s.renderer) return s.orbitApi.attachCamera(st, now)
  const u = (now - t.t0) / 1000
  if (t.kind === 'fade') {
    if (isReduced(s)) return s.orbitApi.attachCamera(st, now)
    st.a = t.from
    st.b = t.to
    st.mix = smooth(0, FADE_S, u)
    if (u >= t.total) {
      finishTrip(s, false)
      return stateAt(s, 0, now)
    }
    return s.orbitApi.attachCamera(st, now)
  }
  const c = curveTime(t, u)
  applyFtlFields(s, st, t, c)
  if (u >= t.total) {
    finishTrip(s, false)
    return stateAt(s, 0, now)
  }
  return s.orbitApi.attachCamera(st, now)
}

function skipTravel(s: AdapterState) {
  if (s.approach) {
    s.orbitApi.finishApproach()
    return
  }
  const t = s.trip
  if (!t) return
  t.skipped = true
  if (t.kind === 'ftl') {
    // Jump to the start of the exit so the arrival still reads (about 0.7 s).
    const hold = Math.max(0, t.total - BASE_JUMP_S)
    const exitU = ADAPT_AT - 0.1 + hold
    const u = (performance.now() - t.t0) / 1000
    if (u < exitU) t.t0 = performance.now() - exitU * 1000
    if (!s.loop) finishTrip(s, true)
    return
  }
  if (!s.loop) finishTrip(s, true)
}

function stillState(s: AdapterState): RenderState {
  const id = framed(s)
  const now = performance.now()
  const map: Partial<Record<SceneId, OrbitPose>> = {}
  if (s.approach && id === s.scene) {
    const u = clamp((now - s.approach.t0) / s.approach.durationMs, 0, 1)
    map[id] = approachPose(s.approach.kind, sceneDefaultOrbit(id, s.simTime), u)
  } else {
    map[id] = s.orbitApi.orbitPoseFor(id)
  }
  const pulsar = s.store.get().pulsar
  return {
    time: STILL_TIME[id],
    dt: 0,
    a: id,
    mix: 0,
    flash: 0,
    velocity: 0,
    fovDeg: 70,
    scroll: 3,
    starK: pulsar.tempK,
    pulsar,
    orbit: map,
    view: s.orbitApi.viewAt(now, id),
    css: [s.cssW, s.cssH],
    map: s.mapApi.current(),
  }
}

function renderStillOnce(s: AdapterState) {
  if (!s.renderer || !s.gpu || !s.surface || !s.R.sceneEnabled) return
  const r = s.renderer
  const surf = s.surface
  vgpu.frame(s.gpu, (f) => r.render(f, surf, stillState(s)))
  s.sky.afterFrame()
}

function loopAllowed(s: AdapterState): boolean {
  if (s.loop || !s.renderer || !s.gpu || !s.surface) return false
  if (!s.ready || s.paused || s.disposed) return false
  if (!s.R.sceneEnabled || isReduced(s) || document.hidden) return false
  return true
}

function flushPending(s: AdapterState, r: NonNullable<AdapterState['renderer']>) {
  if (s.pendingConfig) {
    r.setConfig(s.pendingConfig)
    s.pendingConfig = undefined
  }
  if (s.pendingResize && s.surface) {
    s.pendingResize = false
    r.resize(s.surface.size)
  }
}

function stepLoop(
  s: AdapterState,
  r: NonNullable<AdapterState['renderer']>,
  f: Parameters<Parameters<typeof vgpu.frameLoop>[1]>[0],
) {
  const now = performance.now()
  const raw = (now - s.lastNow) / 1000
  s.lastNow = now
  const dt = Math.min(raw, 0.1)
  if (raw < 0.25) s.frameTimes.push(raw * 1000)
  if (s.frameTimes.length > 90) s.frameTimes.shift()
  s.tickAuto(now)
  s.simTime += dt
  s.orbitApi.updateOrbit(dt, now)
  s.mapApi.updatePan(dt)
  s.mapApi.updateMoon(dt)
  const st = stateAt(s, dt, now)
  s.scroll += dt * (0.3 + st.velocity * 9)
  flushPending(s, r)
  if (s.surface) r.render(f, s.surface, st)
  s.sky.afterFrame()
}

function startLoop(s: AdapterState) {
  if (!loopAllowed(s)) return
  const r = s.renderer!
  const gpu = s.gpu!
  s.lastNow = performance.now()
  s.loop = vgpu.frameLoop(gpu, (f) => stepLoop(s, r, f))
}

function stopLoop(s: AdapterState) {
  s.loop?.stop()
  s.loop = undefined
}

export function createTripApi(s: AdapterState): TripApi {
  return {
    finishTrip: (skipped) => finishTrip(s, skipped),
    flushArrival: () => flushArrival(s),
    startTrip: (to, o, arrival, force) => startTrip(s, to, o, arrival, force),
    skipTravel: () => skipTravel(s),
    renderStillOnce: () => renderStillOnce(s),
    startLoop: () => startLoop(s),
    stopLoop: () => stopLoop(s),
    stateAt: (dt, now) => stateAt(s, dt, now),
  }
}
