// SceneController over the CURRENT renderer (one full-screen body per frame, crossfades and an FTL
// tunnel between them). Same orchestration as main.ts (the debug page), without its DOM HUD.
//
// Real today: init / fallback, setBody, travelTo (FTL with a held cruise so the host can show the
// destination's stories), arrive (first-load FTL exit), skipTravel, settings + auto quality, pause,
// posters, stats.
// STUB (approximated until the renderer grows a solar-system scene, see docs/scene-architecture.md):
// - `map` camera renders the Sun; `orbit` behaves like `focus`.
// - `bodyScreen` / `bodyScreenCircle` use the renderer's projection (`getBodyScreen`) when the renderer has
//   it, and a per-body estimate of the framed body otherwise.
// - `pick` hits only the framed body.
// - `setViewInset` shifts the canvas element (CSS translate) instead of the camera's principal point.

import * as vgpu from 'vgpu'
import type { FrameLoopHandle, Gpu, InitOptions, Surface, Timer } from 'vgpu'
import {
  createRenderer,
  LOOK,
  packEarth,
  packGrey,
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
import { EARTH_URLS, PLANET_URLS, SKY_URLS, posterUrl } from './assets'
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
    const p = decode(SKY_URLS[want])
      .then((im) => {
        skyLoads.delete(want)
        if (disposed) return
        const img: SkyImage = { width: im.w, height: im.h, rgba: im.data }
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
  let simTime = 0
  let scroll = 0
  let lastNow = 0
  let adaptEV = 0
  let fadeTimer: number | undefined
  const frameTimes: number[] = []
  const gpuTimes: number[] = []

  const capabilities = (): SceneCapabilities => ({
    live: ready && R.sceneEnabled,
    map: false,
    freeCamera: false,
    picking: 'focused',
    exactScreenCircles: typeof screenSource()?.getBodyScreen === 'function',
  })

  // The scene the camera frames: the Sun stands in for the map until the renderer has one.
  const framed = (): SceneId => (cameraMode === 'map' ? 'sol' : scene)

  function adaptTo(from: SceneId, to: SceneId) {
    adaptEV = Math.max(-1, Math.min(1, Math.log2(LOOK[from].exposure / LOOK[to].exposure))) * 0.7
  }

  // --- Trips -------------------------------------------------------------------------------------

  function finishTrip(skipped: boolean) {
    const t = trip
    if (!t) return
    trip = undefined
    scene = t.to
    body = t.toBody
    phase = 'idle'
    emit({ type: 'travel-end', at: body, skipped: skipped || t.skipped })
    for (const d of t.done) d()
    if (queued) {
      const q = queued
      queued = undefined
      void startTrip(q.body, q.opts, false).then(() => q.done.forEach((d) => d()))
    }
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
      const toScene = SCENE_OF[to]
      const live = travelMode()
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

  function stateAt(dt: number): RenderState {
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
    if (!t || !renderer) return st
    const u = (performance.now() - t.t0) / 1000
    if (t.kind === 'fade') {
      if (isReduced()) return st
      st.a = t.from
      st.b = t.to
      st.mix = smooth(0, FADE_S, u)
      if (u >= t.total) {
        finishTrip(false)
        return stateAt(0)
      }
      return st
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
      return stateAt(0)
    }
    return st
  }

  function skipTravel() {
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
      const st = stateAt(dt)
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
    surfaceDprCap = cap
    const s = vgpu.surface(gpu, canvas, { dpr: [1, cap] })
    surface = s
    s.onResize(() => {
      pendingResize = true
      if (isReduced())
        requestAnimationFrame(() => {
          renderer?.resize(s.size)
          renderStillOnce()
        })
    })
  }

  async function decode(url: string) {
    const blob = await (await fetch(url)).blob()
    const bmp = await createImageBitmap(blob, {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    })
    const c = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('2d context unavailable')
    ctx.drawImage(bmp, 0, 0)
    const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data
    return { w: bmp.width, h: bmp.height, data: new Uint8Array(data.buffer) }
  }

  async function loadTextures() {
    const [day, night, ocean, clouds] = await Promise.all([
      decode(EARTH_URLS.day),
      decode(EARTH_URLS.night),
      decode(EARTH_URLS.ocean),
      decode(EARTH_URLS.clouds),
    ])
    renderer?.setEarthImages(
      packEarth(day.data, night.data, day.w, day.h, ocean.data, ocean.w, ocean.h),
    )
    renderer?.setEarthClouds(packGrey(clouds.data, clouds.w, clouds.h))
    for (const k of Object.keys(PLANET_URLS) as PlanetTexKey[]) {
      if (disposed) return
      const im = await decode(PLANET_URLS[k])
      renderer?.setPlanetImages({ [k]: { width: im.w, height: im.h, rgba: im.data } })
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
      await renderer.prewarm(surface)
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
    if (!canvas || trip || !ready || !R.sceneEnabled) return null
    const source = screenSource()
    if (typeof source?.getBodyScreen !== 'function')
      return bodyScreenCircle(cameraMode === 'map' ? 'sol' : body)
    const c = source.getBodyScreen()
    if (!c) return null
    // The bounding box includes the inset translate, mid-transition too.
    const box = canvas.getBoundingClientRect()
    return { x: box.left + c.x, y: box.top + c.y, r: c.r }
  }

  function bodyScreenCircle(b: BodyId): ScreenCircle | null {
    if (typeof screenSource()?.getBodyScreen === 'function') {
      const framedBody: BodyId = cameraMode === 'map' ? 'sol' : body
      return b === framedBody ? bodyScreen() : null
    }
    const box = canvasBox()
    if (!box || box.w === 0 || box.h === 0) return null
    // Posters are framed differently from the live camera: no estimate there.
    if (trip || !ready || !R.sceneEnabled) return null
    const s = framed()
    const want = cameraMode === 'map' ? 'sol' : SCENE_OF[b]
    if (want !== s || (cameraMode === 'map' && b !== 'sol')) return null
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
      cameraMode = m
      emit({ type: 'camera', mode: m })
      if (isReduced()) renderStillOnce()
    },
    get cameraMode() {
      return cameraMode
    },
    setViewInset(i) {
      inset = {
        left: Math.max(0, i.left ?? 0),
        right: Math.max(0, i.right ?? 0),
        bottom: Math.max(0, i.bottom ?? 0),
      }
      if (!canvas) return
      canvas.style.transition = isReduced() ? '' : 'translate 240ms cubic-bezier(0.2, 0, 0, 1)'
      canvas.style.translate =
        inset.left || inset.right || inset.bottom
          ? `${(inset.left - inset.right) / 2}px ${-inset.bottom / 2}px`
          : ''
    },
    pick(x, y) {
      let hit: BodyId | null = null
      const candidate: BodyId = cameraMode === 'map' ? 'sol' : body
      const c = bodyScreenCircle(candidate)
      if (c && Math.hypot(x - c.x, y - c.y) <= c.r * 1.1) hit = candidate
      emit({ type: 'pick', body: hit, circle: hit ? c : null })
      return hit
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
      document.removeEventListener('visibilitychange', onVisibility)
      unsubscribeStore()
      listeners.clear()
      surface?.dispose()
      gpu?.dispose()
      surface = undefined
      gpu = undefined
      renderer = undefined
      ready = false
    },
  }
  return controller
}
