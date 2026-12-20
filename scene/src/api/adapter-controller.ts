// Public SceneController methods over the adapter state.
import type { SceneId } from '../renderer'
import { posterUrl } from './assets'
import { disposeTextureWorker } from './textures'
import { SCENE_OF } from './body-scene'
import { capabilities, framed, type AdapterState } from './adapter-state'
import type {
  BodyId,
  CameraMode,
  SceneController,
  SceneListener,
  SceneStats,
  ScreenCircle,
  TravelOptions,
  ViewInset,
} from './contract'

function isReduced(s: AdapterState) {
  return s.R.motion === 'reduced'
}

async function ctlInit(s: AdapterState, c: HTMLCanvasElement) {
  if (s.disposed) return
  if (s.canvas && s.canvas !== c) throw new Error('[scene] init with a different canvas')
  s.canvas = c
  s.orbitApi.measureCss()
  s.orbitApi.resetOrbit()
  s.canvas.style.touchAction = 'none'
  s.canvas.addEventListener('pointerdown', s.orbitApi.onPointerDown)
  s.canvas.addEventListener('wheel', s.orbitApi.onWheel, { passive: false })
  s.canvas.addEventListener('contextmenu', s.orbitApi.onContextMenu)
  window.addEventListener('pointermove', s.orbitApi.onPointerMove)
  window.addEventListener('pointerup', s.orbitApi.onPointerUp)
  window.addEventListener('pointercancel', s.orbitApi.onPointerUp)
  window.addEventListener('keydown', s.orbitApi.onKeyDown)
  document.addEventListener('visibilitychange', s.renderApi.onVisibility)
  s.renderApi.applyState()
  await s.initPromise
}

function ctlSetBody(s: AdapterState, b: BodyId) {
  if (s.trip) s.tripApi.finishTrip(true)
  void s.tripApi.startTrip(b, { instant: !s.ready || !s.R.sceneEnabled }, false, 'fade')
}

function ctlTravelTo(s: AdapterState, b: BodyId, o?: TravelOptions) {
  if (o?.instant) {
    ctlSetBody(s, b)
    return Promise.resolve()
  }
  if (s.trip) {
    if (s.trip.toBody === b) return new Promise<void>((d) => s.trip?.done.push(d))
    if (s.queued?.body === b) return new Promise<void>((d) => s.queued?.done.push(d))
    return new Promise<void>((d) => {
      s.queued = { body: b, opts: o, done: [d] }
    })
  }
  return s.tripApi.startTrip(b, o, false)
}

function ctlArrive(s: AdapterState, b: BodyId, o?: TravelOptions) {
  if (s.trip) return ctlTravelTo(s, b, o)
  if (!s.ready && !s.failed && s.hasGpu && s.store.get().scene3d) {
    return new Promise<void>((d) => {
      s.pendingArrival = { body: b, opts: o, done: [d] }
    })
  }
  return s.tripApi.startTrip(b, o, true)
}

// The focus view fades into the map faster than into another view: the map pulls away from the body
// at once, so a slow fade would show the focus scene's body next to a smaller map one.
const CAM_FADE_S = 0.6
const MAP_FADE_S = 0.3

function cameraFadeFor(s: AdapterState, from: SceneId, to: CameraMode) {
  const on = s.ready && s.R.sceneEnabled && s.loop && !s.trip && !isReduced(s)
  if (!on) return undefined
  const durS = to === 'map' ? MAP_FADE_S : CAM_FADE_S
  const now = performance.now()
  // Into the map the scene keeps its framing (panel inset included) while it fades: the map's first
  // frames are built to match it, and the inset glide would move and grow the body under them.
  const view = to === 'map' ? s.orbitApi.viewAt(now, from) : null
  return { from, t0: now, pose: s.orbitApi.orbitPoseFor(from), durS, view }
}

function ctlSetCameraMode(s: AdapterState, m: CameraMode) {
  if (m === s.cameraMode) return
  const from = framed(s)
  // Where the focus view drew the body, measured before the switch: the pull-back starts there.
  const disc = m === 'map' && !s.trip ? s.geometryApi.canvasDisc() : null
  s.camFade = cameraFadeFor(s, from, m)
  s.overZoom = 0
  s.cameraMode = m
  // An arrival heading into the map now heads into the body (or back), whichever is framed.
  if (s.trip && s.trip.arrival) s.trip.to = m === 'map' ? 'map' : SCENE_OF[s.trip.toBody]
  if (m !== 'map') {
    s.mapHighlight = null
    s.mapFly = null
    s.mapFocus = null
    s.mapVelYaw = 0
    s.mapVelPitch = 0
  }
  s.mapDrag = null
  if (m === 'map') {
    void s.ensureTextures('map')
    s.mapApi.startFly(s.trip ? s.trip.toBody : s.body, disc)
  }
  s.emit({ type: 'camera', mode: m })
  if (isReduced(s)) s.tripApi.renderStillOnce()
}

function ctlZoomBy(s: AdapterState, factor: number) {
  if (s.cameraMode === 'map') {
    s.mapApi.zoomBy(factor)
    return
  }
  if (!s.orbitApi.canOrbit()) return
  s.orbitApi.applyZoom(factor, performance.now())
}

function ctlSetViewInset(s: AdapterState, i: ViewInset) {
  const next = {
    left: Math.max(0, i.left ?? 0),
    right: Math.max(0, i.right ?? 0),
    bottom: Math.max(0, i.bottom ?? 0),
  }
  const same =
    next.left === s.inset.left && next.right === s.inset.right && next.bottom === s.inset.bottom
  if (same) return
  const now = performance.now()
  const cur = s.orbitApi.insetAt(now)
  s.inset = next
  if (isReduced(s)) {
    s.insetCur = { ...next }
    s.insetFrom = { ...next }
    s.insetAnim = false
    s.tripApi.renderStillOnce()
    return
  }
  s.insetFrom = { ...cur }
  s.insetCur = { ...cur }
  s.insetT0 = now
  s.insetAnim = true
}

function ctlPick(s: AdapterState, x: number, y: number) {
  if (performance.now() < s.suppressPickUntil) return null
  let hit: BodyId | null = null
  let hitCircle: ScreenCircle | null = null
  if (s.cameraMode === 'map') {
    hit = s.mapApi.hitAt(x, y)
    hitCircle = hit ? s.geometryApi.bodyScreenCircle(hit) : null
  } else {
    const c = s.geometryApi.bodyScreenCircle(s.body)
    if (c && Math.hypot(x - c.x, y - c.y) <= c.r * 1.1) {
      hit = s.body
      hitCircle = c
    }
  }
  s.emit({ type: 'pick', body: hit, circle: hitCircle })
  return hit
}

function ctlSetHighlight(s: AdapterState, b: BodyId | null) {
  if (b === s.mapHighlight) return
  s.mapHighlight = b
  // The loop picks it up next frame; a still frame (reduced motion) needs a redraw.
  if (s.cameraMode === 'map' && !s.loop) s.tripApi.renderStillOnce()
}

function ctlPause(s: AdapterState) {
  s.paused = true
  s.tripApi.stopLoop()
}

function ctlResume(s: AdapterState) {
  s.paused = false
  s.tripApi.startLoop()
}

function ctlStats(s: AdapterState): SceneStats {
  const n = s.frameTimes.length
  const ms = n ? s.frameTimes.reduce((a, b) => a + b, 0) / n : 0
  const g = s.gpuTimes.length ? s.gpuTimes.reduce((a, b) => a + b, 0) / s.gpuTimes.length : -1
  return {
    fps: ms ? 1000 / ms : 0,
    gpuMs: g,
    size: s.surface ? [s.surface.size[0], s.surface.size[1]] : [0, 0],
    dpr: s.surface?.dpr ?? 0,
    body: s.controller.body,
    phase: s.phase,
    tier: s.R.tier,
    auto: s.R.auto,
  }
}

function ctlOn(s: AdapterState, l: SceneListener) {
  s.listeners.add(l)
  return () => void s.listeners.delete(l)
}

function ctlDispose(s: AdapterState) {
  s.disposed = true
  s.tripApi.stopLoop()
  window.clearTimeout(s.fadeTimer)
  s.orbitApi.cancelIdleCut()
  if (s.approach?.guard !== undefined) window.clearTimeout(s.approach.guard)
  s.approach = undefined
  s.orbitApi.releasePointers()
  if (s.canvas) {
    s.canvas.removeEventListener('pointerdown', s.orbitApi.onPointerDown)
    s.canvas.removeEventListener('wheel', s.orbitApi.onWheel)
    s.canvas.removeEventListener('contextmenu', s.orbitApi.onContextMenu)
  }
  window.removeEventListener('pointermove', s.orbitApi.onPointerMove)
  window.removeEventListener('pointerup', s.orbitApi.onPointerUp)
  window.removeEventListener('pointercancel', s.orbitApi.onPointerUp)
  window.removeEventListener('keydown', s.orbitApi.onKeyDown)
  document.removeEventListener('visibilitychange', s.renderApi.onVisibility)
  s.unsubscribeStore()
  s.listeners.clear()
  s.surface?.dispose()
  s.gpu?.dispose()
  s.surface = undefined
  s.gpu = undefined
  s.renderer = undefined
  s.ready = false
  disposeTextureWorker()
}

export function createController(s: AdapterState): SceneController {
  return {
    init: (c) => ctlInit(s, c),
    get body() {
      return s.trip ? s.trip.toBody : s.body
    },
    get phase() {
      return s.phase
    },
    get capabilities() {
      return capabilities(s)
    },
    settings: s.store,
    resolved: () => s.R,
    setBody: (b) => ctlSetBody(s, b),
    travelTo: (b, o) => ctlTravelTo(s, b, o),
    arrive: (b, o) => ctlArrive(s, b, o),
    skipTravel: () => s.tripApi.skipTravel(),
    setCameraMode: (m) => ctlSetCameraMode(s, m),
    get cameraMode() {
      return s.cameraMode
    },
    zoomBy: (factor) => ctlZoomBy(s, factor),
    setViewInset: (i) => ctlSetViewInset(s, i),
    pick: (x, y) => ctlPick(s, x, y),
    hitTest: (x, y) => (s.cameraMode === 'map' ? s.mapApi.hitAt(x, y) : null),
    setHighlight: (b) => ctlSetHighlight(s, b),
    bodyScreenCircle: (b) => s.geometryApi.bodyScreenCircle(b),
    bodyScreen: () => s.geometryApi.bodyScreen(),
    posterUrl,
    pause: () => ctlPause(s),
    resume: () => ctlResume(s),
    stats: () => ctlStats(s),
    on: (l) => ctlOn(s, l),
    dispose: () => ctlDispose(s),
  }
}
