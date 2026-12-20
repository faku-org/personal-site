// Trips (FTL jumps, crossfades, cuts), frame loop and still frames of the scene controller.
import * as vgpu from 'vgpu'
import { approachKind } from '../camera'
import type { RenderState, SceneId } from '../renderer'
import { ADAPT_TAU, BASE_JUMP_S, FADE_S, STILL_TIME, adaptDelta, bump, smooth } from '../timeline'
import type { BodyId, TravelMode, TravelOptions } from './contract'
import { SCENE_OF } from './body-scene'
import { framed, type AdapterState } from './adapter-state'
import type { Trip } from './adapter-types'

const CSS_FADE_MS = 420
const CUT_MS = 400
const DEFAULT_TRIP_MS = 6500
const DEFAULT_ARRIVAL_MS = 3400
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

function shouldApproach(s: AdapterState, t: Trip, skipped: boolean): boolean {
  return (
    t.kind === 'ftl' &&
    !skipped &&
    !t.skipped &&
    !isReduced(s) &&
    s.cameraMode !== 'map' &&
    approachKind(t.to) !== null
  )
}

function finishTrip(s: AdapterState, skipped: boolean) {
  const t = s.trip
  if (!t) return
  s.trip = undefined
  // A trip into the map (the first-visit arrival) lands on the map; the body is still the stop.
  s.scene = SCENE_OF[t.toBody]
  s.body = t.toBody
  s.phase = 'idle'
  const doApproach = shouldApproach(s, t, skipped)
  // A move ends on the body's parked camera: the body view takes over from the map camera with
  // nothing changing on screen.
  if (t.kind === 'fly') {
    s.mapFly = null
    s.mapHighlight = null
    leaveMapForTrip(s, false)
  }
  if (s.cameraMode !== 'map') s.visited = true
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
  /** The camera and focus the map frame holds when an FTL trip leaves (null for the arrival). */
  fromMap: Trip['fromMap']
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
    fromMap: null,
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
    fromMap: a.arrival ? null : a.fromMap,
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

/**
 * How a trip is drawn. The warp bubble plays for an arrival and when the caller asks for it (the
 * navigation menu); every other trip is a camera move through the map world (from the map to a body,
 * or from one body view to another through the bridge). Reduced motion and cuts have no camera move.
 */
function tripMode(
  s: AdapterState,
  o: TravelOptions | undefined,
  force: TravelMode | undefined,
  arrival: boolean,
): TravelMode {
  const live = travelMode(s)
  if (o?.instant) return 'cut'
  if (live === 'cut') return live
  const want = force ?? (live === 'fade' ? 'fly' : (o?.mode ?? (arrival ? 'ftl' : 'fly')))
  if (want === 'cut') return 'cut'
  if (want === 'ftl' && live === 'ftl') return 'ftl'
  if (isReduced(s)) return 'fade'
  return arrival ? 'fade' : 'fly'
}

function startFlyTrip(s: AdapterState, a: TripArgs): boolean {
  const total = s.mapApi.startMoveIn(a.to)
  if (total === null) return false
  s.phase = 'traveling'
  s.emit({
    type: 'travel-start',
    from: a.from,
    to: a.to,
    mode: 'fly',
    durationMs: total * 1000,
    arrival: false,
  })
  const trip: Trip = {
    kind: 'fly',
    t0: performance.now(),
    from: 'map',
    to: a.toScene,
    toBody: a.to,
    total,
    arrival: false,
    adapted: true,
    skipped: false,
    done: [a.done],
    fromMap: null,
  }
  s.trip = trip
  guard(s, trip)
  return true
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
    let mode = tripMode(s, o, force, arrival)
    void s.ensureTextures(SCENE_OF[to])
    s.orbitApi.failApproach()
    s.orbitApi.releasePointers()
    const fromMap = { cam: s.mapApi.liveCamera(), focus: s.mapApi.focusBody() }
    const a: TripArgs = { to, o, arrival, from, fromScene, toScene, done, fromMap }
    // A move keeps the map camera until it lands (the trip's end leaves the map for the body view).
    if (mode === 'fly') {
      // Already in that body's view: nothing to move.
      if (s.cameraMode === 'focus' && to === from) {
        done()
        return
      }
      if (startFlyTrip(s, a)) return
      mode = 'fade'
    }
    leaveMapForTrip(s, arrival)
    if (to === from && fromScene === toScene && !arrival) {
      done()
      return
    }
    // Leaving for another body drops the accumulated zoom (cut; approaches reset via resetOrbit too).
    s.orbitApi.resetDistance(fromScene)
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
  return {
    time: s.simTime,
    dt,
    a: 'map',
    mix: 0,
    flash: 0,
    velocity: 0,
    fovDeg: 70,
    scroll: s.scroll,
    adaptEV: s.adaptEV,
    css: [s.cssW, s.cssH],
  }
}

function applyFtlFields(s: AdapterState, st: RenderState, t: Trip, c: number) {
  const up = smooth(0, 0.9, c) ** 3
  const down = 1 - (1 - smooth(1.6, BASE_JUMP_S, c)) ** 3
  st.velocity = Math.max(c < 1.6 ? up : 1 - down, 0)
  st.fovDeg = 70 + 25 * st.velocity + 14 * bump(c, 0.25, 0.22) - 8 * bump(c, 2.35, 0.2)
  st.flash = bump(c, 2.3, 0.12)
  // The map frames on both sides of the bubble: the camera it leaves, then the one it lands on.
  if (!t.arrival) {
    st.a = 'map'
    st.b = 'ftl'
    st.mix = smooth(0.1, 0.7, c)
    if (c > 0.7) {
      st.a = 'ftl'
      st.b = 'map'
      st.mix = smooth(1.9, 2.4, c)
    }
  } else {
    st.a = 'ftl'
    st.b = 'map'
    st.mix = smooth(1.9, 2.4, c)
  }
  if (!t.adapted && c >= ADAPT_AT) {
    t.adapted = true
    adaptTo(s, 'ftl', t.to)
  }
}

function stateAt(s: AdapterState, dt: number, now = performance.now()): RenderState {
  const st = baseState(s, dt)
  const t = s.trip
  if (!t || !s.renderer) return s.orbitApi.attachCamera(st, now)
  const u = (now - t.t0) / 1000
  // A cut, a reduced-motion fade or a camera move: the frame is the map camera as it is.
  if (t.kind === 'fade' || t.kind === 'fly') {
    if (!isReduced(s) && u >= t.total) {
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
  if (t.kind === 'fly') {
    // Land the camera now.
    const now = performance.now()
    if (s.mapFly) {
      s.mapFly.leg = s.mapFly.legs.length - 1
      s.mapFly.t0 = now - s.mapFly.legs[s.mapFly.leg]!.plan.dur * 1000
    }
    t.t0 = Math.min(t.t0, now - t.total * 1000)
    if (!s.loop) finishTrip(s, true)
    return
  }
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
  const now = performance.now()
  const focus = s.mapApi.focusBody()
  const st: RenderState = {
    time: STILL_TIME[focus ? SCENE_OF[focus] : 'map'],
    dt: 0,
    a: 'map',
    mix: 0,
    flash: 0,
    velocity: 0,
    fovDeg: 70,
    scroll: 3,
    css: [s.cssW, s.cssH],
  }
  return s.orbitApi.attachCamera(st, now)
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
