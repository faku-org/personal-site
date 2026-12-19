// SceneController over the CURRENT renderer (one full-screen body per frame, crossfades and an FTL
// tunnel between them). Same orchestration as main.ts (the debug page), without its DOM HUD.
//
// Real today: init / fallback, setBody, travelTo (FTL with a held cruise so the host can show the
// destination's stories), arrive (first-load FTL exit), skipTravel, settings + auto quality, pause,
// posters, stats.
// Orbit camera: pointer/touch drag + wheel/pinch zoom around the current body (per-scene damped orbit,
// idle return to the slow drift). Arrival approach paths play after the FTL transit ends (or `arrive`):
// spline fly-around for planets/Earth/moon, drop from above for the Sun; both skippable.
// STUB (approximated until the renderer grows a solar-system scene, see docs/scene-architecture.md):
// - `map` camera renders the Sun.
// - `bodyScreen` / `bodyScreenCircle` use the renderer's projection (`getBodyScreen`) when the renderer has
//   it, and a per-body estimate of the framed body otherwise.
// - `pick` hits only the framed body.
// `setViewInset` moves the camera's principal point (off-axis projection, canvas stays full-viewport) and
// scales the framing so the body fits the free area; inset changes animate over 240 ms.

import * as vgpu from 'vgpu'
import type { FrameLoopHandle, Gpu, InitOptions, Surface, Timer } from 'vgpu'
import {
  createRenderer,
  LOOK,
  REQUIRED_LIMITS,
  type PlanetTexKey,
  type RenderState,
  type Renderer,
  type SceneId,
  type SkyImage,
} from '../renderer'
import { shaders } from '../shaders-browser'
import {
  pickInitialTier,
  resolveSettings,
  type AdapterHints,
  type Resolved,
} from '../settings/apply'
import { initAuto, rollingMean, stepAuto, type AutoState } from '../settings/auto'
import { TIER_TABLE, type SkyMapTier, type Tier } from '../settings/schema'
import { createSettingsStore } from '../settings/store'
import {
  approachKind,
  approachPose,
  clamp,
  computeView,
  sceneDefaultOrbit,
  zoomBounds,
  type OrbitPose,
  type ViewProjection,
} from '../camera'
import { EARTH_URLS, PLANET_URLS, SKY_URLS, posterUrl } from './assets'
import { decodeTexture, disposeTextureWorker } from './textures'
import { layoutMap, mapHit, mapIndexOf, mapUniform, type MapLayout } from '../map'
import type {
  BodyId,
  CameraMode,
  FallbackReason,
  SceneCapabilities,
  SceneController,
  SceneControllerOptions,
  SceneEvent,
  SceneListener,
  ScenePhase,
  SceneStats,
  SceneStorage,
  ScreenCircle,
  TravelMode,
  TravelOptions,
  ViewInset,
} from './contract'

const SCENE_OF: Record<BodyId, SceneId> = {
  sol: 'sol',
  tierra: 'tierra',
  luna: 'luna',
  marte: 'marte',
  jupiter: 'jupiter',
  saturno: 'saturno',
  neptuno: 'neptuno',
  salto: 'ftl',
  pulsar: 'pulsar',
}

const FADE_S = 0.5
const CSS_FADE_MS = 420
const CUT_MS = 400
// The jump curve the renderer was tuned with (main.ts): spool 0..0.9 s, exit 1.6..2.5 s. At 1.0 s the
// origin is gone and the bubble is at full speed, so a longer trip holds that instant.
const BASE_JUMP_S = 2.5
const CRUISE_AT = 1.0
const ADAPT_AT = 1.9
const DEFAULT_TRIP_MS = 6500
const DEFAULT_ARRIVAL_MS = 3400
const ADAPT_TAU = 0.8
const APPROACH_MS = 2800
const SUN_APPROACH_MS = 3000
const INSET_MS = 240
// Camera mode change (body <-> map) without a trip: a short crossfade of the two views.
const CAM_FADE_S = 0.6
// Zoom-out past a body's far limit that keeps pushing (ln of the extra factor) leaves for the map.
const ZOOM_OUT_TO_MAP = 0.45
const ZOOM_OUT_RESET_MS = 700
const IDLE_RETURN_MS = 6000
const MAX_EL = (80 * Math.PI) / 180

function cubicBezierEase(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx
  return (t: number) => {
    const x = clamp(t, 0, 1)
    let u = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(u) - x
      if (Math.abs(err) < 1e-6) break
      const d = sampleDX(u)
      if (Math.abs(d) < 1e-6) break
      u = clamp(u - err / d, 0, 1)
    }
    let lo = 0
    let hi = 1
    if (Math.abs(sampleX(u) - x) > 1e-4) {
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5
        if (sampleX(mid) < x) lo = mid
        else hi = mid
      }
      u = (lo + hi) * 0.5
    }
    return sampleY(u)
  }
}
const insetEase = cubicBezierEase(0.2, 0, 1, 1)

interface Approach {
  kind: 'orbit' | 'sun'
  scene: SceneId
  t0: number
  durationMs: number
  guard?: number
}

interface OrbitInput {
  offAz: number
  offEl: number
  dist: number
  distTarget: number
  velAz: number
  velEl: number
  lastInput: number
  returning: boolean
  dragging: boolean
}
const STILL_TIME: Record<SceneId, number> = {
  sol: 9.0,
  pulsar: 0.31,
  tierra: 4.0,
  luna: 30.0,
  marte: 30.0,
  jupiter: 30.0,
  saturno: 32.0,
  neptuno: 30.0,
  ftl: 2.0,
  map: 9.0,
}

// STUB: apparent radius of the framed body as a fraction of the canvas height, from the renderer's
// camera constants (SUN fov 40 / dist 5, PULSAR fov 34 / dist 18 lensed, planets fov 34 / PLANET_DIST).
const RADIUS_EST: Record<SceneId, number | null> = {
  sol: 0.28,
  pulsar: 0.12,
  tierra: 0.45,
  luna: 0.43,
  marte: 0.41,
  jupiter: 0.31,
  saturno: 0.23,
  neptuno: 0.39,
  ftl: null,
  map: null,
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))

interface Trip {
  kind: 'fade' | 'ftl'
  t0: number
  from: SceneId
  to: SceneId
  toBody: BodyId
  total: number // seconds
  arrival: boolean
  adapted: boolean
  skipped: boolean
  done: Array<() => void>
}

function safeStorage(): SceneStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function createSceneController(opts: SceneControllerOptions = {}): SceneController {
  const hasGpu = typeof navigator !== 'undefined' && 'gpu' in navigator
  const store = createSettingsStore({
    storage: opts.storage === undefined ? safeStorage() : opts.storage,
    reducedMotionQuery:
      typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null,
    webgpu: hasGpu,
  })

  const listeners = new Set<SceneListener>()
  const emit = (e: SceneEvent) => {
    for (const l of [...listeners]) l(e)
  }

  let canvas: HTMLCanvasElement | undefined
  let initPromise: Promise<void> | undefined
  let gpu: Gpu | undefined
  let surface: Surface | undefined
  let surfaceDprCap = 2
  let renderer: Renderer | undefined
  let ready = false
  let failed: { reason: FallbackReason; message?: string } | undefined
  let disposed = false
  let paused = false
  let gpuTimer: Timer | undefined
  let loop: FrameLoopHandle | undefined
  let pendingConfig: Resolved['render'] | undefined
  let pendingResize = false

  let initialTier: Tier = 'media'
  let autoTier: Tier = initialTier
  let autoState: AutoState | undefined
  let lastAutoTick = 0
  const resolve = () => resolveSettings(store.get(), store.getSystem(), autoTier)
  let R: Resolved = resolve()
  const isReduced = () => R.motion === 'reduced'

  // Sky map (NASA Deep Star Maps 2020): Baja = procedural only, Media = 4K,
  // Alta/Ultra = 8K. Loaded lazily after the first frame; until a map is bound
  // the procedural starfield shows. Baja binds the 1x1 placeholder.
  type SkyKey = '4k' | '8k'
  const skyImages = new Map<SkyKey, SkyImage>()
  const skyLoads = new Map<SkyKey, Promise<void>>()
  let skyBound: SkyMapTier = 'none'
  let skyUnlocked = false
  const currentSkyTier = (): SkyMapTier => TIER_TABLE[R.tier].skyMap
  function syncSky() {
    if (!renderer || !skyUnlocked || !R.sceneEnabled || disposed) return
    const want = currentSkyTier()
    if (want === skyBound) return
    if (want === 'none') {
      renderer.setSkyImage(null)
      skyBound = 'none'
      if (isReduced()) renderStillOnce()
      return
    }
    const cached = skyImages.get(want)
    if (cached) {
      renderer.setSkyImage(cached)
      skyBound = want
      if (isReduced()) renderStillOnce()
      return
    }
    if (skyLoads.has(want)) return
    const p = decodeTexture({ kind: 'rgba', url: SKY_URLS[want] })
      .then((im) => {
        skyLoads.delete(want)
        if (disposed || im.kind !== 'rgba') return
        const img: SkyImage = { width: im.width, height: im.height, rgba: im.rgba, mips: im.mips }
        skyImages.set(want, img)
        if (currentSkyTier() === want && renderer) {
          renderer.setSkyImage(img)
          skyBound = want
          if (isReduced()) renderStillOnce()
        }
      })
      .catch((e) => {
        skyLoads.delete(want)
        console.error(`[scene] sky map ${want}`, e)
      })
    skyLoads.set(want, p)
  }
  function afterFrame() {
    if (skyUnlocked) return
    skyUnlocked = true
    // The first frame is on screen (submitted after the pipelines were compiled): the host can
    // lift its loading cover now without revealing a blank canvas.
    emit({ type: 'loaded', what: 'frame' })
    syncSky()
  }

  let body: BodyId = opts.initialBody ?? 'sol'
  let scene: SceneId = SCENE_OF[body]
  let trip: Trip | undefined
  let queued: { body: BodyId; opts?: TravelOptions; done: Array<() => void> } | undefined
  // The first-load arrival waits for WebGPU: it only makes sense inside the live scene.
  let pendingArrival: { body: BodyId; opts?: TravelOptions; done: Array<() => void> } | undefined

  function flushArrival() {
    const p = pendingArrival
    if (!p) return
    pendingArrival = undefined
    void startTrip(p.body, p.opts, true).then(() => p.done.forEach((d) => d()))
  }
  let phase: ScenePhase = 'booting'
  let cameraMode: CameraMode = 'focus'
  let inset: Required<ViewInset> = { left: 0, right: 0, bottom: 0 }
  let insetCur: Required<ViewInset> = { left: 0, right: 0, bottom: 0 }
  let insetFrom: Required<ViewInset> = { left: 0, right: 0, bottom: 0 }
  let insetT0 = 0
  let insetAnim = false
  let cssW = 1
  let cssH = 1
  let approach: Approach | undefined
  let camFade: { from: SceneId; t0: number; pose: OrbitPose } | undefined
  const orbit: OrbitInput = {
    offAz: 0,
    offEl: 0,
    dist: 0,
    distTarget: 0,
    velAz: 0,
    velEl: 0,
    lastInput: -1e9,
    returning: false,
    dragging: false,
  }
  const pointers = new Map<number, { x: number; y: number }>()
  let dragLast: { x: number; y: number; t: number } | null = null
  let pinchPrev = 0
  let dragged = false
  let suppressPickUntil = 0
  let idleCutTimer: number | undefined
  let simTime = 0
  let scroll = 0
  let lastNow = 0
  let adaptEV = 0
  let fadeTimer: number | undefined
  const frameTimes: number[] = []
  const gpuTimes: number[] = []

  const capabilities = (): SceneCapabilities => ({
    live: ready && R.sceneEnabled,
    map: true,
    freeCamera: true,
    picking: cameraMode === 'map' ? 'ray' : 'focused',
    exactScreenCircles: typeof screenSource()?.getBodyScreen === 'function',
  })

  // The scene the camera frames: the system map while in map mode, the stop's body otherwise.
  const framed = (): SceneId => (cameraMode === 'map' ? 'map' : scene)

  // Current map layout (CSS px relative to the canvas box) and its packed shader buffer. Both are
  // cached per canvas size: the layout only changes on resize, so frames reuse the same buffer (the
  // renderer uploads it only when the object changes) and labels / picking reuse the same layout.
  // The portrait map is a world taller than the screen: the visitor drags it (mapPanY, CSS px, <= 0)
  // with inertia; the buffer is rebuilt only when the pan or the size changes.
  let mapCache: {
    w: number
    h: number
    panY: number
    layout: MapLayout
    data: Float32Array<ArrayBuffer>
  } | null = null
  let mapHighlight: BodyId | null = null
  // Luna only shows on the map close to Earth: Earth or Luna under the pointer / focused, or the
  // stop you are at. 0 hidden .. 1 shown, eased in the loop (a still frame jumps to the target).
  let mapMoon = 0
  function mapMoonWanted() {
    const near = (b: BodyId | null) => b === 'tierra' || b === 'luna'
    return near(mapHighlight) || near(trip ? trip.toBody : body)
  }
  function updateMapMoon(dt: number) {
    const target = mapMoonWanted() ? 1 : 0
    mapMoon = target + (mapMoon - target) * Math.exp(-dt * 8)
    if (Math.abs(mapMoon - target) < 0.004) mapMoon = target
  }
  let mapPanY = 0
  let mapPanVel = 0
  let mapDrag: { id: number; y: number; t: number; moved: number } | null = null
  function mapLayoutFor(w: number, h: number) {
    if (!mapCache || mapCache.w !== w || mapCache.h !== h) {
      const layout = layoutMap(w, h)
      mapPanY = clamp(mapPanY, layout.panMin, 0)
      mapCache = { w, h, panY: mapPanY, layout, data: mapUniform(layout, mapPanY) }
    } else if (mapCache.panY !== mapPanY) {
      mapCache = { ...mapCache, panY: mapPanY, data: mapUniform(mapCache.layout, mapPanY) }
    }
    return mapCache
  }
  /** Move the map world to vertical pan y (clamped). True when it moved. */
  function setMapPan(y: number): boolean {
    const next = clamp(y, mapLayoutNow().layout.panMin, 0)
    if (Math.abs(next - mapPanY) < 0.01) return false
    mapPanY = next
    emit({ type: 'map-pan', y: mapPanY })
    if (!loop) renderStillOnce()
    return true
  }
  function mapPannable() {
    return (
      cameraMode === 'map' &&
      !!ready &&
      R.sceneEnabled &&
      !trip &&
      !disposed &&
      mapLayoutNow().layout.panMin < 0
    )
  }
  function updateMapPan(dt: number) {
    if (mapDrag || cameraMode !== 'map') return
    if (Math.abs(mapPanVel) < 4) {
      mapPanVel = 0
      return
    }
    const moved = setMapPan(mapPanY + mapPanVel * dt)
    mapPanVel = moved ? mapPanVel * Math.exp(-dt * 3.2) : 0
  }
  /** Scroll the map so a body sits in the band between the top bar and the route strip. */
  function revealOnMap(b: BodyId | null) {
    if (!b) return
    const L = mapLayoutNow().layout
    if (L.panMin >= 0) return
    const mb = L.bodies.find((x) => x.id === b)
    if (!mb) return
    const top = 96
    const bottom = L.h - 240
    const y = mb.y + mapPanY
    if (y - mb.r >= top && y + mb.r <= bottom) return
    mapPanVel = 0
    setMapPan((top + bottom) / 2 - mb.y)
  }
  function mapLayoutNow() {
    const box = canvasBox()
    return mapLayoutFor(box?.w || cssW, box?.h || cssH)
  }
  function currentMap() {
    const sel = trip ? trip.toBody : body
    return {
      data: mapLayoutNow().data,
      selected: mapIndexOf(sel),
      highlight: mapIndexOf(mapHighlight),
      moon: loop ? mapMoon : mapMoonWanted() ? 1 : 0,
    }
  }

  // --- Orbit camera + approach paths + view inset ---------------------------------------------

  function measureCss() {
    if (!canvas) return
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (w > 0) cssW = w
    if (h > 0) cssH = h
  }

  function insetAt(now: number): Required<ViewInset> {
    if (!insetAnim || isReduced()) return insetCur
    const t = clamp((now - insetT0) / INSET_MS, 0, 1)
    if (t >= 1) {
      insetCur = { ...inset }
      insetAnim = false
      return insetCur
    }
    const e = insetEase(t)
    insetCur = {
      left: insetFrom.left + (inset.left - insetFrom.left) * e,
      right: insetFrom.right + (inset.right - insetFrom.right) * e,
      bottom: insetFrom.bottom + (inset.bottom - insetFrom.bottom) * e,
    }
    return insetCur
  }

  function viewAt(now: number, dominant: SceneId): ViewProjection {
    if (cssW <= 1 || cssH <= 1) measureCss()
    return computeView(dominant, cssW, cssH, insetAt(now))
  }

  function cancelIdleCut() {
    if (idleCutTimer !== undefined) {
      window.clearTimeout(idleCutTimer)
      idleCutTimer = undefined
    }
  }

  function resetDistance(id: SceneId = framed()) {
    const dist = sceneDefaultOrbit(id, simTime).dist
    orbit.dist = dist
    orbit.distTarget = dist
  }

  function resetOrbit(id: SceneId = framed()) {
    orbit.offAz = 0
    orbit.offEl = 0
    orbit.velAz = 0
    orbit.velEl = 0
    orbit.returning = false
    orbit.dragging = false
    resetDistance(id)
    orbit.lastInput = -1e9
    cancelIdleCut()
  }

  function releasePointers() {
    mapDrag = null
    if (canvas) {
      for (const id of pointers.keys()) {
        try {
          canvas.releasePointerCapture(id)
        } catch {
          // already released
        }
      }
    }
    pointers.clear()
    orbit.dragging = false
    dragLast = null
    pinchPrev = 0
    orbit.velAz = 0
    orbit.velEl = 0
    cancelIdleCut()
  }

  function noteInput(now: number) {
    orbit.lastInput = now
    orbit.returning = false
    cancelIdleCut()
  }

  function scheduleIdleCut() {
    if (!isReduced()) return
    cancelIdleCut()
    idleCutTimer = window.setTimeout(() => {
      idleCutTimer = undefined
      if (!isReduced() || trip || approach || pointers.size > 0) return
      // Idle return only resets the orbit angles; the zoom persists.
      orbit.offAz = 0
      orbit.offEl = 0
      orbit.velAz = 0
      orbit.velEl = 0
      renderStillOnce()
    }, IDLE_RETURN_MS)
  }

  function orbitInputAllowed(): boolean {
    return (
      !!ready &&
      R.sceneEnabled &&
      !trip &&
      !approach &&
      !paused &&
      !disposed &&
      cameraMode !== 'map'
    )
  }

  function pointerDistance() {
    const ps = [...pointers.values()]
    if (ps.length < 2) return 0
    return Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y)
  }

  function applyDrag(dx: number, dy: number, dt: number, now: number) {
    const id = framed()
    const sens = 2.6 / Math.max(320, Math.min(cssW, cssH))
    const dAz = -dx * sens
    const dEl = dy * sens
    orbit.offAz += dAz
    orbit.offEl += dEl
    const base = sceneDefaultOrbit(id, simTime)
    orbit.offEl = clamp(orbit.offEl, -MAX_EL - base.el, MAX_EL - base.el)
    if (dt > 0.001) {
      orbit.velAz = orbit.velAz * 0.5 + clamp(dAz / dt, -8, 8) * 0.5
      orbit.velEl = orbit.velEl * 0.5 + clamp(dEl / dt, -8, 8) * 0.5
    }
    noteInput(now)
    if (isReduced()) renderStillOnce()
  }

  // Scrolling far out of a body: once the camera sits at its far limit, more zoom-out accumulates and
  // past ZOOM_OUT_TO_MAP the view crossfades to the system map (wheel, trackpad pinch, touch pinch
  // and the '-' key all come through applyZoom). Zooming in or pausing resets it.
  let overZoom = 0
  let overZoomT = 0
  function pushOut(factor: number, now: number, atLimit: boolean) {
    if (factor <= 1 || !atLimit) {
      overZoom = 0
      return
    }
    if (now - overZoomT > ZOOM_OUT_RESET_MS) overZoom = 0
    overZoomT = now
    overZoom += Math.log(factor)
    if (overZoom < ZOOM_OUT_TO_MAP) return
    overZoom = 0
    releasePointers()
    controller.setCameraMode('map')
  }

  function applyZoom(factor: number, now: number) {
    const id = framed()
    if (id === 'ftl') {
      // Salto has no zoom: pushing out goes straight toward the map.
      pushOut(factor, now, true)
      return
    }
    measureCss()
    const bounds = zoomBounds(id, cssW, cssH, insetAt(now))
    const atLimit = orbit.distTarget >= bounds.max * 0.999 && orbit.dist >= bounds.max * 0.96
    orbit.distTarget = clamp(orbit.distTarget * factor, bounds.min, bounds.max)
    pushOut(factor, now, atLimit)
    if (cameraMode === 'map') return
    noteInput(now)
    if (isReduced()) {
      orbit.dist = orbit.distTarget
      scheduleIdleCut()
      renderStillOnce()
    }
  }

  const onPointerDown = (e: PointerEvent) => {
    if (!canvas) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (cameraMode === 'map') {
      // Map: one finger / the mouse drags the world (portrait); a tap still picks (click).
      if (mapDrag || !mapPannable()) return
      mapDrag = { id: e.pointerId, y: e.clientY, t: performance.now(), moved: 0 }
      mapPanVel = 0
      dragged = false
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        // capture may be unavailable
      }
      return
    }
    if (!orbitInputAllowed()) return
    measureCss()
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // capture may be unavailable
    }
    const now = performance.now()
    dragged = false
    if (pointers.size === 1) {
      dragLast = { x: e.clientX, y: e.clientY, t: now }
      orbit.dragging = true
      orbit.velAz = 0
      orbit.velEl = 0
      noteInput(now)
    } else if (pointers.size === 2) {
      orbit.dragging = false
      dragLast = null
      pinchPrev = pointerDistance()
      orbit.velAz = 0
      orbit.velEl = 0
      noteInput(now)
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    if (mapDrag && e.pointerId === mapDrag.id) {
      const now = performance.now()
      const dy = e.clientY - mapDrag.y
      const dt = Math.max((now - mapDrag.t) / 1000, 1e-3)
      mapDrag.y = e.clientY
      mapDrag.t = now
      mapDrag.moved += Math.abs(dy)
      if (mapDrag.moved > 6) dragged = true
      setMapPan(mapPanY + dy)
      mapPanVel = mapPanVel * 0.5 + clamp(dy / dt, -4000, 4000) * 0.5
      return
    }
    if (!pointers.has(e.pointerId)) return
    if (!orbitInputAllowed()) {
      releasePointers()
      return
    }
    const now = performance.now()
    const nx = e.clientX
    const ny = e.clientY
    pointers.set(e.pointerId, { x: nx, y: ny })
    if (pointers.size === 1 && orbit.dragging && dragLast) {
      const dx = nx - dragLast.x
      const dy = ny - dragLast.y
      const dt = (now - dragLast.t) / 1000
      dragLast = { x: nx, y: ny, t: now }
      if (dx !== 0 || dy !== 0) dragged = true
      applyDrag(dx, dy, dt, now)
    } else if (pointers.size >= 2) {
      const nd = pointerDistance()
      if (pinchPrev > 1 && nd > 1) applyZoom(pinchPrev / nd, now)
      pinchPrev = nd
    }
  }

  const onPointerUp = (e: PointerEvent) => {
    if (mapDrag && e.pointerId === mapDrag.id) {
      const stale = performance.now() - mapDrag.t > 90
      mapDrag = null
      try {
        canvas?.releasePointerCapture(e.pointerId)
      } catch {
        // already released
      }
      if (dragged) suppressPickUntil = performance.now() + 250
      if (stale || isReduced()) mapPanVel = 0
      return
    }
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    try {
      canvas?.releasePointerCapture(e.pointerId)
    } catch {
      // already released
    }
    const now = performance.now()
    if (pointers.size === 0) {
      const wasDragging = orbit.dragging
      const lastT = dragLast?.t ?? now
      orbit.dragging = false
      dragLast = null
      pinchPrev = 0
      if (dragged) suppressPickUntil = now + 250
      if (wasDragging) {
        noteInput(now)
        if (isReduced()) {
          orbit.velAz = 0
          orbit.velEl = 0
          scheduleIdleCut()
        } else if (now - lastT > 120) {
          orbit.velAz = 0
          orbit.velEl = 0
        } else {
          orbit.velAz *= 0.35
          orbit.velEl *= 0.35
        }
      } else {
        noteInput(now)
        if (isReduced()) scheduleIdleCut()
      }
    } else if (pointers.size === 1) {
      const p = [...pointers.values()][0]!
      dragLast = { x: p.x, y: p.y, t: now }
      orbit.dragging = true
      orbit.velAz = 0
      orbit.velEl = 0
      pinchPrev = 0
      noteInput(now)
    }
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    if (cameraMode === 'map') {
      if (!mapPannable()) return
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      mapPanVel = 0
      setMapPan(mapPanY - clamp(e.deltaY * unit, -400, 400))
      return
    }
    if (!orbitInputAllowed()) return
    if (framed() === 'ftl') return
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
    const dy = clamp(e.deltaY * unit, -400, 400)
    applyZoom(Math.exp(dy * 0.0012), performance.now())
  }

  const editableTarget = (el: EventTarget | null) =>
    el instanceof HTMLElement &&
    (el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable)

  const onKeyDown = (e: KeyboardEvent) => {
    let factor: number
    if (e.key === '+' || e.key === '=') factor = 0.85
    else if (e.key === '-' || e.key === '_') factor = 1 / 0.85
    else return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (editableTarget(e.target) || editableTarget(document.activeElement)) return
    if (!orbitInputAllowed() || framed() === 'ftl') return
    applyZoom(factor, performance.now())
  }

  function orbitPoseFor(id: SceneId): OrbitPose {
    const base = sceneDefaultOrbit(id, simTime)
    if (id !== framed()) return base
    const el = clamp(base.el + orbit.offEl, -MAX_EL, MAX_EL)
    if (id === 'ftl') return { az: base.az + orbit.offAz, el, dist: 0 }
    return { az: base.az + orbit.offAz, el, dist: orbit.dist }
  }

  function willApproach(t: Trip): boolean {
    if (t.kind !== 'ftl' || t.skipped || isReduced() || t.to === 'map') return false
    return approachKind(SCENE_OF[t.toBody]) !== null
  }

  function startApproach(id: SceneId) {
    const kind = approachKind(id)
    if (!kind) return
    const durationMs = id === 'sol' ? SUN_APPROACH_MS : APPROACH_MS
    resetOrbit(id)
    const a: Approach = { kind, scene: id, t0: performance.now(), durationMs }
    approach = a
    emit({ type: 'approach', active: true })
    a.guard = window.setTimeout(() => {
      if (approach === a) finishApproach()
    }, durationMs + 900)
  }

  function finishApproach() {
    const a = approach
    if (!a) return
    approach = undefined
    if (a.guard !== undefined) window.clearTimeout(a.guard)
    resetOrbit(a.scene)
    emit({ type: 'approach', active: false })
    if (isReduced()) renderStillOnce()
  }

  function failApproach() {
    const a = approach
    if (!a) return
    approach = undefined
    if (a.guard !== undefined) window.clearTimeout(a.guard)
    resetOrbit()
    emit({ type: 'approach', active: false })
  }

  function poseForScene(id: SceneId, st: RenderState, now: number): OrbitPose {
    // The view being faded out keeps the pose it had (zoom included) while it fades.
    if (camFade && !trip && id === camFade.from && id !== framed()) return camFade.pose
    if (id === 'ftl') {
      return trip ? sceneDefaultOrbit('ftl', simTime) : orbitPoseFor('ftl')
    }
    if (trip) {
      if (st.a === 'ftl' && st.b === id && willApproach(trip)) {
        return approachPose(approachKind(id) ?? 'orbit', sceneDefaultOrbit(id, simTime), 0)
      }
      return id === scene ? orbitPoseFor(id) : sceneDefaultOrbit(id, simTime)
    }
    if (approach && id === scene) {
      const u = clamp((now - approach.t0) / approach.durationMs, 0, 1)
      return approachPose(approach.kind, sceneDefaultOrbit(id, simTime), u)
    }
    return id === scene ? orbitPoseFor(id) : sceneDefaultOrbit(id, simTime)
  }

  function attachCamera(st: RenderState, now: number): RenderState {
    const ids: SceneId[] = st.b && st.mix > 0 ? [st.a, st.b] : [st.a]
    const map: Partial<Record<SceneId, OrbitPose>> = {}
    for (const id of ids) map[id] = poseForScene(id, st, now)
    st.orbit = map
    if (cameraMode === 'map') st.map = currentMap()
    const dominant: SceneId = st.b && st.mix > 0 ? st.b : st.a
    st.view = viewAt(now, dominant)
    return st
  }

  function updateOrbit(dt: number, now: number) {
    if (approach) {
      if (now - approach.t0 >= approach.durationMs) finishApproach()
      else return
    }
    if (trip) return
    const id = framed()
    const base = sceneDefaultOrbit(id, simTime)
    // Inertia after release.
    if (pointers.size === 0 && !isReduced()) {
      if (Math.abs(orbit.velAz) > 1e-4 || Math.abs(orbit.velEl) > 1e-4) {
        orbit.offAz += orbit.velAz * dt
        orbit.offEl += orbit.velEl * dt
        orbit.offEl = clamp(orbit.offEl, -MAX_EL - base.el, MAX_EL - base.el)
        const decay = Math.exp(-dt / 0.22)
        orbit.velAz *= decay
        orbit.velEl *= decay
        if (Math.abs(orbit.velAz) < 1e-4) orbit.velAz = 0
        if (Math.abs(orbit.velEl) < 1e-4) orbit.velEl = 0
      }
    }
    // Zoom + clamp.
    if (id !== 'ftl') {
      const bounds = zoomBounds(id, cssW, cssH, insetAt(now))
      orbit.distTarget = clamp(orbit.distTarget, bounds.min, bounds.max)
      orbit.dist = clamp(orbit.dist, bounds.min, bounds.max)
      if (isReduced()) orbit.dist = orbit.distTarget
      else {
        orbit.dist += (orbit.distTarget - orbit.dist) * (1 - Math.exp(-dt / 0.09))
        if (Math.abs(orbit.distTarget - orbit.dist) < 1e-4) orbit.dist = orbit.distTarget
      }
    } else {
      orbit.dist = 0
      orbit.distTarget = 0
    }
    // Idle: ease the orbit angles back into the slow idle drift (cut under reduced motion).
    // The zoom distance persists on the current body.
    const idle = pointers.size === 0 && now - orbit.lastInput > IDLE_RETURN_MS
    const needsReturn = orbit.offAz !== 0 || orbit.offEl !== 0
    if (idle && needsReturn) {
      if (isReduced()) {
        orbit.offAz = 0
        orbit.offEl = 0
        orbit.velAz = 0
        orbit.velEl = 0
      } else {
        if (!orbit.returning) {
          orbit.returning = true
          orbit.offAz = orbit.offAz - Math.round(orbit.offAz / (2 * Math.PI)) * 2 * Math.PI
          orbit.velAz = 0
          orbit.velEl = 0
        }
        const k = 1 - Math.exp(-dt / 0.65)
        orbit.offAz += (0 - orbit.offAz) * k
        orbit.offEl += (0 - orbit.offEl) * k
        if (Math.abs(orbit.offAz) < 1e-4) orbit.offAz = 0
        if (Math.abs(orbit.offEl) < 1e-4) orbit.offEl = 0
        if (orbit.offAz === 0 && orbit.offEl === 0) {
          orbit.returning = false
        }
      }
    } else if (!idle) {
      orbit.returning = false
    }
  }

  function adaptTo(from: SceneId, to: SceneId) {
    adaptEV = Math.max(-1, Math.min(1, Math.log2(LOOK[from].exposure / LOOK[to].exposure))) * 0.7
  }

  // --- Trips -------------------------------------------------------------------------------------

  function finishTrip(skipped: boolean) {
    const t = trip
    if (!t) return
    trip = undefined
    // A trip into the map (the first-visit arrival) lands on the map; the body is still the stop.
    scene = SCENE_OF[t.toBody]
    body = t.toBody
    phase = 'idle'
    const doApproach =
      t.kind === 'ftl' &&
      !skipped &&
      !t.skipped &&
      !isReduced() &&
      cameraMode !== 'map' &&
      approachKind(t.to) !== null
    resetOrbit(scene)
    emit({ type: 'travel-end', at: body, skipped: skipped || t.skipped })
    for (const d of t.done) d()
    if (queued) {
      const q = queued
      queued = undefined
      void startTrip(q.body, q.opts, false).then(() => q.done.forEach((d) => d()))
      return
    }
    if (doApproach) startApproach(t.to)
  }

  function travelMode(): TravelMode {
    if (!ready || !R.sceneEnabled) return 'cut'
    if (R.skipTravel) return 'fade'
    return 'ftl'
  }

  // A trip that cannot finish in the frame loop (paused, hidden tab) still ends on time.
  function guard(t: Trip) {
    window.setTimeout(
      () => {
        if (trip === t) finishTrip(false)
      },
      t.total * 1000 + 500,
    )
  }

  function startTrip(
    to: BodyId,
    o: TravelOptions | undefined,
    arrival: boolean,
    force?: TravelMode,
  ): Promise<void> {
    return new Promise<void>((done) => {
      const from = body
      const fromScene = framed()
      // The first-visit arrival on the map exits the FTL bubble straight into the map (crossfade),
      // not into the stop's body and then a cut to the map.
      const toScene: SceneId = arrival && cameraMode === 'map' ? 'map' : SCENE_OF[to]
      const live = travelMode()
      failApproach()
      releasePointers()
      // A trip leaves the map: the camera follows the ship to the destination.
      if (!arrival && cameraMode === 'map') {
        cameraMode = 'focus'
        emit({ type: 'camera', mode: cameraMode })
      }
      const mode: TravelMode = o?.instant ? 'cut' : force && live !== 'cut' ? force : live
      if (to === from && fromScene === toScene && !arrival) {
        done()
        return
      }
      // Leaving for another body drops the accumulated zoom (cut; approaches reset via resetOrbit too).
      resetDistance(fromScene)
      if (mode === 'cut' || mode === 'fade') {
        const ms = o?.instant
          ? 0
          : mode === 'cut'
            ? CUT_MS
            : isReduced()
              ? CSS_FADE_MS
              : FADE_S * 1000
        phase = 'traveling'
        emit({ type: 'travel-start', from, to, mode, durationMs: ms, arrival })
        trip = {
          kind: 'fade',
          t0: performance.now(),
          from: fromScene,
          to: toScene,
          toBody: to,
          total: ms / 1000,
          arrival,
          adapted: true,
          skipped: false,
          done: [done],
        }
        guard(trip)
        if (mode === 'cut' || !renderer) {
          window.setTimeout(() => finishTrip(false), ms)
          return
        }
        if (isReduced()) {
          // Reduced motion: CSS fade of the canvas around one still frame.
          if (canvas) {
            canvas.style.transition = `opacity ${CSS_FADE_MS / 2}ms linear`
            canvas.style.opacity = '0'
          }
          window.clearTimeout(fadeTimer)
          fadeTimer = window.setTimeout(() => {
            finishTrip(false)
            renderStillOnce()
            if (canvas) canvas.style.opacity = ''
          }, CSS_FADE_MS / 2)
          return
        }
        adaptTo(fromScene, toScene)
        return
      }
      const total = Math.max(
        BASE_JUMP_S,
        (o?.durationMs ?? (arrival ? DEFAULT_ARRIVAL_MS : DEFAULT_TRIP_MS)) / 1000,
      )
      phase = 'traveling'
      emit({ type: 'travel-start', from, to, mode, durationMs: total * 1000, arrival })
      const now = performance.now()
      trip = {
        kind: 'ftl',
        // The arrival starts inside the bubble, already at cruise.
        t0: arrival ? now - CRUISE_AT * 1000 : now,
        from: arrival ? 'ftl' : fromScene,
        to: toScene,
        toBody: to,
        total: arrival ? total + CRUISE_AT : total,
        arrival,
        adapted: false,
        skipped: false,
        done: [done],
      }
      guard(trip)
      if (arrival) scene = 'ftl'
    })
  }

  // Remaps trip time onto the tuned 2.5 s curve, holding the cruise for longer trips.
  function curveTime(t: Trip, u: number) {
    const hold = Math.max(0, t.total - BASE_JUMP_S)
    if (u <= CRUISE_AT) return u
    if (u < CRUISE_AT + hold) return CRUISE_AT
    return u - hold
  }

  function stateAt(dt: number, now = performance.now()): RenderState {
    adaptEV *= Math.exp(-dt / ADAPT_TAU)
    const pulsar = store.get().pulsar
    const st: RenderState = {
      time: simTime,
      dt,
      a: framed(),
      mix: 0,
      flash: 0,
      velocity: 0,
      fovDeg: 70,
      scroll,
      adaptEV,
      starK: pulsar.tempK,
      pulsar,
    }
    const t = trip
    if (!t && camFade && renderer && !isReduced()) {
      const u = (now - camFade.t0) / 1000
      if (u >= CAM_FADE_S || camFade.from === framed()) camFade = undefined
      else {
        st.a = camFade.from
        st.b = framed()
        st.mix = smooth(0, CAM_FADE_S, u)
      }
    }
    if (!t || !renderer) return attachCamera(st, now)
    const u = (now - t.t0) / 1000
    if (t.kind === 'fade') {
      if (isReduced()) return attachCamera(st, now)
      st.a = t.from
      st.b = t.to
      st.mix = smooth(0, FADE_S, u)
      if (u >= t.total) {
        finishTrip(false)
        return stateAt(0, now)
      }
      return attachCamera(st, now)
    }
    const c = curveTime(t, u)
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
      adaptTo('ftl', t.to)
    }
    if (u >= t.total) {
      finishTrip(false)
      return stateAt(0, now)
    }
    return attachCamera(st, now)
  }

  function skipTravel() {
    if (approach) {
      finishApproach()
      return
    }
    const t = trip
    if (!t) return
    t.skipped = true
    if (t.kind === 'ftl') {
      // Jump to the start of the exit so the arrival still reads (about 0.7 s).
      const hold = Math.max(0, t.total - BASE_JUMP_S)
      const exitU = ADAPT_AT - 0.1 + hold
      const u = (performance.now() - t.t0) / 1000
      if (u < exitU) t.t0 = performance.now() - exitU * 1000
      if (!loop) finishTrip(true)
      return
    }
    if (!loop) finishTrip(true)
  }

  // --- Rendering ---------------------------------------------------------------------------------

  function stillState(): RenderState {
    const s = framed()
    const now = performance.now()
    const map: Partial<Record<SceneId, OrbitPose>> = {}
    if (approach && s === scene) {
      const u = clamp((now - approach.t0) / approach.durationMs, 0, 1)
      map[s] = approachPose(approach.kind, sceneDefaultOrbit(s, simTime), u)
    } else {
      map[s] = orbitPoseFor(s)
    }
    return {
      time: STILL_TIME[s],
      dt: 0,
      a: s,
      mix: 0,
      flash: 0,
      velocity: 0,
      fovDeg: 70,
      scroll: 3,
      starK: store.get().pulsar.tempK,
      pulsar: store.get().pulsar,
      orbit: map,
      view: viewAt(now, s),
      map: currentMap(),
    }
  }

  function renderStillOnce() {
    if (!renderer || !gpu || !surface || !R.sceneEnabled) return
    const r = renderer
    const s = surface
    vgpu.frame(gpu, (f) => r.render(f, s, stillState()))
    afterFrame()
  }

  function startLoop() {
    if (loop || !renderer || !gpu || !surface || !ready || paused || disposed) return
    if (!R.sceneEnabled || isReduced() || document.hidden) return
    const r = renderer
    lastNow = performance.now()
    loop = vgpu.frameLoop(gpu, (f) => {
      const now = performance.now()
      const raw = (now - lastNow) / 1000
      lastNow = now
      const dt = Math.min(raw, 0.1)
      if (raw < 0.25) frameTimes.push(raw * 1000)
      if (frameTimes.length > 90) frameTimes.shift()
      tickAuto(now)
      simTime += dt
      updateOrbit(dt, now)
      updateMapPan(dt)
      updateMapMoon(dt)
      const st = stateAt(dt, now)
      scroll += dt * (0.3 + st.velocity * 9)
      if (pendingConfig) {
        r.setConfig(pendingConfig)
        pendingConfig = undefined
      }
      if (pendingResize && surface) {
        pendingResize = false
        r.resize(surface.size)
      }
      if (surface) r.render(f, surface, st)
      afterFrame()
    })
  }

  function stopLoop() {
    loop?.stop()
    loop = undefined
  }

  function tickAuto(now: number) {
    if (!R.auto || !autoState || now - lastAutoTick < 250 || frameTimes.length < 30) return
    lastAutoTick = now
    const next = stepAuto(autoState, {
      now,
      frameMs: rollingMean(frameTimes, 60),
      gpuMs: gpuTimes.length >= 30 ? rollingMean(gpuTimes, 60) : undefined,
    })
    const changed = next.tier !== autoState.tier
    autoState = next
    if (changed) {
      autoTier = next.tier
      frameTimes.length = 0
      gpuTimes.length = 0
      applyState()
    }
  }

  function makeSurface(cap: number) {
    if (!gpu || !canvas) return
    measureCss()
    surfaceDprCap = cap
    const s = vgpu.surface(gpu, canvas, { dpr: [1, cap] })
    surface = s
    s.onResize(() => {
      pendingResize = true
      measureCss()
      if (isReduced())
        requestAnimationFrame(() => {
          renderer?.resize(s.size)
          renderStillOnce()
        })
    })
  }

  // Planet maps the system map shows load first (the home view), then the rest.
  const MAP_FIRST: readonly PlanetTexKey[] = [
    'marsTex',
    'jupiterTex',
    'saturnTex',
    'ringTex',
    'neptuneTex',
    'lunaTex',
  ]

  // Decoding, channel packing and mip chains run in a worker (textures.ts); the main thread only
  // uploads the finished levels. One texture at a time keeps the memory peak low on phones.
  async function loadTextures() {
    const e = await decodeTexture({
      kind: 'earth',
      day: EARTH_URLS.day,
      night: EARTH_URLS.night,
      ocean: EARTH_URLS.ocean,
    })
    if (disposed) return
    if (e.kind === 'earth') renderer?.setEarthImages(e)
    const keys = Object.keys(PLANET_URLS) as PlanetTexKey[]
    const order = [...MAP_FIRST, ...keys.filter((k) => !MAP_FIRST.includes(k))]
    for (const k of order) {
      const im = await decodeTexture({ kind: 'rgba', url: PLANET_URLS[k] })
      if (disposed) return
      if (im.kind === 'rgba') {
        renderer?.setPlanetImages({
          [k]: { width: im.width, height: im.height, rgba: im.rgba, mips: im.mips },
        })
      }
      if (k === MAP_FIRST[MAP_FIRST.length - 1]) {
        // Clouds next: the map's Earth wears them, the rest of the planets can wait for them.
        const c = await decodeTexture({ kind: 'grey', url: EARTH_URLS.clouds })
        if (disposed) return
        if (c.kind === 'grey') renderer?.setEarthClouds(c)
        emit({ type: 'loaded', what: 'textures' })
        if (isReduced()) renderStillOnce()
      }
    }
    if (isReduced()) renderStillOnce()
  }

  async function initGpu() {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) throw new Error('no WebGPU adapter')
    const canTime = adapter.features.has('timestamp-query')
    const info = (adapter as unknown as { info?: Record<string, unknown> }).info ?? {}
    const hints: AdapterHints = {
      vendor: info.vendor as string | undefined,
      architecture: info.architecture as string | undefined,
      device: info.device as string | undefined,
      description: info.description as string | undefined,
      isFallback: (adapter as unknown as { isFallbackAdapter?: boolean }).isFallbackAdapter,
      maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      coarsePointer: window.matchMedia('(pointer: coarse)').matches,
      deviceMemory: (navigator as unknown as { deviceMemory?: number }).deviceMemory,
      cores: navigator.hardwareConcurrency,
    }
    const g = await vgpu.init({
      requiredLimits: REQUIRED_LIMITS,
      ...(canTime ? { requiredFeatures: ['timestamp-query'] } : {}),
    } as InitOptions)
    return { g, canTime, hints }
  }

  async function startRenderer() {
    try {
      const { g, canTime, hints } = await initGpu()
      if (disposed) {
        g.dispose()
        return
      }
      gpu = g
      initialTier = pickInitialTier(hints)
      autoTier = initialTier
      autoState = initAuto(initialTier, performance.now())
      R = resolve()
      if (canTime) {
        gpuTimer = vgpu.timer(g)
        gpuTimer.onResults((spans) => {
          const total = Object.values(spans).reduce((a, b) => a + b, 0)
          gpuTimes.push(total)
          if (gpuTimes.length > 90) gpuTimes.shift()
        })
      }
      makeSurface(R.render.dprCap)
      if (!surface) throw new Error('no surface')
      renderer = createRenderer(vgpu, g, shaders, {
        size: surface.size,
        timer: gpuTimer,
        config: R.render,
      })
      // The view the page opens on first (the map, or the deep-linked body; the FTL tunnel too when
      // the first-load arrival is waiting); the other scenes compile in the background.
      const first: SceneId[] = [framed()]
      if (pendingArrival || trip) first.push('ftl', SCENE_OF[pendingArrival?.body ?? body])
      await renderer.prewarm(surface, first)
      ready = true
      if (phase === 'booting') phase = trip ? 'traveling' : 'idle'
      emit({ type: 'ready', capabilities: capabilities() })
      flushArrival()
      loadTextures().catch((e) => console.error('[scene] textures', e))
      if (isReduced()) renderStillOnce()
      else startLoop()
    } catch (err) {
      console.error('[scene]', err)
      failed = { reason: 'error', message: (err as Error)?.message ?? String(err) }
      store.setSystem({ webgpu: false })
    }
  }

  function fallbackReason(): FallbackReason | null {
    if (failed) return failed.reason
    if (R.sceneBlockedReason) return 'no-webgpu'
    if (!R.sceneEnabled) return 'disabled'
    return null
  }

  // Reconcile everything that depends on settings. Idempotent; runs on every store change.
  function applyState() {
    const prev = R
    if (store.get().quality === 'auto' && !prev.auto && autoState) {
      autoTier = initialTier
      autoState = initAuto(initialTier, performance.now())
    }
    R = resolve()
    emit({ type: 'resolved', resolved: R })
    if (!canvas) return

    if (!R.sceneEnabled) {
      if (trip) finishTrip(false)
      stopLoop()
      if (phase === 'booting') phase = 'idle'
      flushArrival()
      const reason = fallbackReason()
      if (reason) emit({ type: 'fallback', reason, message: failed?.message })
      return
    }
    if (!ready) {
      initPromise ??= startRenderer()
      return
    }
    if (!prev.sceneEnabled) emit({ type: 'ready', capabilities: capabilities() })
    if (JSON.stringify(R.render) !== JSON.stringify(prev.render)) applyRenderConfig()
    if (isReduced() !== (prev.motion === 'reduced') || !prev.sceneEnabled) {
      stopLoop()
      if (isReduced()) renderStillOnce()
      else startLoop()
    } else if (isReduced() && !loop) {
      renderStillOnce()
    }
    syncSky()
  }

  function applyRenderConfig() {
    if (!renderer || !surface) return
    if (R.render.dprCap !== surfaceDprCap) {
      surface.dispose()
      makeSurface(R.render.dprCap)
      pendingResize = true
    }
    if (loop) {
      pendingConfig = R.render
    } else if (surface) {
      renderer.setConfig(R.render)
      renderer.resize(surface.size)
      pendingResize = false
    }
  }

  const onVisibility = () => (document.hidden ? stopLoop() : startLoop())
  const unsubscribeStore = store.subscribe(() => applyState())

  // --- Geometry (STUB) ---------------------------------------------------------------------------

  function canvasBox() {
    if (!canvas) return null
    // Layout box without the inset translate (offset* and client* ignore transforms).
    let left = canvas.offsetLeft
    let top = canvas.offsetTop
    const parent = canvas.offsetParent
    if (parent) {
      const p = parent.getBoundingClientRect()
      left += p.left
      top += p.top
    }
    return { left, top, w: canvas.clientWidth, h: canvas.clientHeight }
  }

  // The renderer reports the framed body's projection (CSS px relative to the canvas, every frame, null
  // during travel) once it has `getBodyScreen`; until then the estimates below stand in.
  function screenSource(): { getBodyScreen?: () => ScreenCircle | null } | undefined {
    return renderer as (Renderer & { getBodyScreen?: () => ScreenCircle | null }) | undefined
  }

  function bodyScreen(): ScreenCircle | null {
    if (!canvas || trip || !ready || !R.sceneEnabled || cameraMode === 'map') return null
    const source = screenSource()
    if (typeof source?.getBodyScreen !== 'function') return bodyScreenCircle(body)
    const c = source.getBodyScreen()
    if (!c) return null
    // The canvas stays full-viewport; its box is the viewport origin.
    const box = canvas.getBoundingClientRect()
    return { x: box.left + c.x, y: box.top + c.y, r: c.r }
  }

  // Map body under client coordinates (live map only, like the labels and the shader discs).
  function mapHitAt(x: number, y: number): BodyId | null {
    const box = canvasBox()
    if (!box || box.w === 0 || box.h === 0 || trip || !ready || !R.sceneEnabled) return null
    const m = mapLayoutFor(box.w, box.h)
    const skip = mapMoonWanted() ? undefined : 'luna'
    return mapHit(m.layout, x - box.left, y - box.top, m.panY, skip)?.id ?? null
  }

  function bodyScreenCircle(b: BodyId): ScreenCircle | null {
    const box = canvasBox()
    if (!box || box.w === 0 || box.h === 0) return null
    // Posters are framed differently from the live camera: no estimate there.
    if (trip || !ready || !R.sceneEnabled) return null
    if (cameraMode === 'map') {
      const m = mapLayoutFor(box.w, box.h)
      const body = m.layout.bodies.find((x) => x.id === b)
      if (!body) return null
      return { x: box.left + body.x, y: box.top + body.y + m.panY, r: body.r }
    }
    if (typeof screenSource()?.getBodyScreen === 'function') {
      return b === body ? bodyScreen() : null
    }
    const s = framed()
    const want = SCENE_OF[b]
    if (want !== s) return null
    const frac = RADIUS_EST[s]
    if (frac === null) return null
    const aspect = box.w / box.h
    // Earth is framed off-centre (camera looks at x = 0.62, ~9.4 deg left of the planet).
    const cxFrac = s === 'tierra' ? 0.5 - 0.5 * (0.1655 / (0.3057 * aspect)) : 0.5
    return {
      x: box.left + cxFrac * box.w + (inset.left - inset.right) / 2,
      y: box.top + 0.5 * box.h - inset.bottom / 2,
      r: frac * box.h,
    }
  }

  // --- Public ------------------------------------------------------------------------------------

  const controller: SceneController = {
    async init(c) {
      if (disposed) return
      if (canvas && canvas !== c) throw new Error('[scene] init with a different canvas')
      canvas = c
      measureCss()
      resetOrbit(framed())
      canvas.style.touchAction = 'none'
      canvas.addEventListener('pointerdown', onPointerDown)
      canvas.addEventListener('wheel', onWheel, { passive: false })
      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
      window.addEventListener('pointercancel', onPointerUp)
      window.addEventListener('keydown', onKeyDown)
      document.addEventListener('visibilitychange', onVisibility)
      applyState()
      await initPromise
    },
    get body() {
      return trip ? trip.toBody : body
    },
    get phase() {
      return phase
    },
    get capabilities() {
      return capabilities()
    },
    settings: store,
    resolved: () => R,
    setBody(b) {
      if (trip) finishTrip(true)
      void startTrip(b, { instant: !ready || !R.sceneEnabled }, false, 'fade')
    },
    travelTo(b, o) {
      if (o?.instant) {
        controller.setBody(b)
        return Promise.resolve()
      }
      if (trip) {
        if (trip.toBody === b) return new Promise<void>((d) => trip?.done.push(d))
        if (queued?.body === b) return new Promise<void>((d) => queued?.done.push(d))
        return new Promise<void>((d) => {
          queued = { body: b, opts: o, done: [d] }
        })
      }
      return startTrip(b, o, false)
    },
    arrive(b, o) {
      if (trip) return controller.travelTo(b, o)
      if (!ready && !failed && hasGpu && store.get().scene3d) {
        return new Promise<void>((d) => {
          pendingArrival = { body: b, opts: o, done: [d] }
        })
      }
      return startTrip(b, o, true)
    },
    skipTravel,
    setCameraMode(m) {
      if (m === cameraMode) return
      const from = framed()
      camFade =
        ready && R.sceneEnabled && loop && !trip && !isReduced()
          ? { from, t0: performance.now(), pose: orbitPoseFor(from) }
          : undefined
      overZoom = 0
      cameraMode = m
      // An arrival heading into the map now heads into the body (or back), whichever is framed.
      if (trip && trip.arrival) trip.to = m === 'map' ? 'map' : SCENE_OF[trip.toBody]
      if (m !== 'map') mapHighlight = null
      mapDrag = null
      mapPanVel = 0
      emit({ type: 'camera', mode: m })
      // Back on the map: the stop you were at is in view.
      if (m === 'map') revealOnMap(trip ? trip.toBody : body)
      if (isReduced()) renderStillOnce()
    },
    get cameraMode() {
      return cameraMode
    },
    zoomBy(factor) {
      if (!orbitInputAllowed()) return
      applyZoom(factor, performance.now())
    },
    setViewInset(i) {
      const next = {
        left: Math.max(0, i.left ?? 0),
        right: Math.max(0, i.right ?? 0),
        bottom: Math.max(0, i.bottom ?? 0),
      }
      const same =
        next.left === inset.left && next.right === inset.right && next.bottom === inset.bottom
      if (same) return
      const now = performance.now()
      const cur = insetAt(now)
      inset = next
      if (isReduced()) {
        insetCur = { ...next }
        insetFrom = { ...next }
        insetAnim = false
        renderStillOnce()
        return
      }
      insetFrom = { ...cur }
      insetCur = { ...cur }
      insetT0 = now
      insetAnim = true
    },
    pick(x, y) {
      if (performance.now() < suppressPickUntil) return null
      let hit: BodyId | null = null
      let hitCircle: ScreenCircle | null = null
      if (cameraMode === 'map') {
        hit = mapHitAt(x, y)
        hitCircle = hit ? bodyScreenCircle(hit) : null
      } else {
        const c = bodyScreenCircle(body)
        if (c && Math.hypot(x - c.x, y - c.y) <= c.r * 1.1) {
          hit = body
          hitCircle = c
        }
      }
      emit({ type: 'pick', body: hit, circle: hitCircle })
      return hit
    },
    hitTest(x, y) {
      return cameraMode === 'map' ? mapHitAt(x, y) : null
    },
    setHighlight(b) {
      if (b === mapHighlight) return
      mapHighlight = b
      // A stop focused in the route scrolls into view on the tall (portrait) map.
      if (cameraMode === 'map') revealOnMap(b)
      // The loop picks it up next frame; a still frame (reduced motion) needs a redraw.
      if (cameraMode === 'map' && !loop) renderStillOnce()
    },
    bodyScreenCircle,
    bodyScreen,
    posterUrl,
    pause() {
      paused = true
      stopLoop()
    },
    resume() {
      paused = false
      startLoop()
    },
    stats(): SceneStats {
      const n = frameTimes.length
      const ms = n ? frameTimes.reduce((a, b) => a + b, 0) / n : 0
      const g = gpuTimes.length ? gpuTimes.reduce((a, b) => a + b, 0) / gpuTimes.length : -1
      return {
        fps: ms ? 1000 / ms : 0,
        gpuMs: g,
        size: surface ? [surface.size[0], surface.size[1]] : [0, 0],
        dpr: surface?.dpr ?? 0,
        body: controller.body,
        phase,
        tier: R.tier,
        auto: R.auto,
      }
    },
    on(l) {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    dispose() {
      disposed = true
      stopLoop()
      window.clearTimeout(fadeTimer)
      cancelIdleCut()
      if (approach?.guard !== undefined) window.clearTimeout(approach.guard)
      approach = undefined
      releasePointers()
      if (canvas) {
        canvas.removeEventListener('pointerdown', onPointerDown)
        canvas.removeEventListener('wheel', onWheel)
      }
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('visibilitychange', onVisibility)
      unsubscribeStore()
      listeners.clear()
      surface?.dispose()
      gpu?.dispose()
      surface = undefined
      gpu = undefined
      renderer = undefined
      ready = false
      disposeTextureWorker()
    },
  }
  return controller
}
