import * as vgpu from 'vgpu'
import type { FrameLoopHandle, Gpu, InitOptions, Surface, Timer } from 'vgpu'
import {
  createRenderer,
  packEarth,
  packGrey,
  REQUIRED_LIMITS,
  SCENES,
  LOOK,
  PULSAR_K,
  findMoonTransit,
  type RenderState,
  type Renderer,
  type SceneId,
  type PlanetTexKey,
  type SkyImage,
} from './renderer'
import { shaders } from './shaders-browser'
import {
  pickInitialTier,
  resolveSettings,
  type AdapterHints,
  type Resolved,
} from './settings/apply'
import { initAuto, rollingMean, stepAuto, type AutoState } from './settings/auto'
import { TIER_TABLE, type SkyMapTier, type Tier } from './settings/schema'
import { createSettingsStore } from './settings/store'
import { createSettingsPanel, type SettingsPanel } from './ui/settings-panel'
import dayUrl from '../assets/earth/day.jpg?url'
import lunaUrl from '../assets/planets/luna_albedo.jpg?url'
import lunaHeightUrl from '../assets/planets/luna_height.png?url'
import marsUrl from '../assets/planets/marte_albedo.jpg?url'
import marsHeightUrl from '../assets/planets/marte_height.png?url'
import jupiterUrl from '../assets/planets/jupiter_albedo.jpg?url'
import saturnUrl from '../assets/planets/saturno_albedo.jpg?url'
import ringsUrl from '../assets/planets/saturno_rings.png?url'
import neptuneUrl from '../assets/planets/neptuno_albedo.jpg?url'
import ioUrl from '../assets/planets/io_albedo.jpg?url'
import europaUrl from '../assets/planets/europa_albedo.jpg?url'
import ganymedeUrl from '../assets/planets/ganymedes_albedo.jpg?url'
import callistoUrl from '../assets/planets/calisto_albedo.jpg?url'
import cloudsUrl from '../assets/planets/tierra_clouds.jpg?url'
import nightUrl from '../assets/earth/night.jpg?url'
import oceanUrl from '../assets/earth/ocean.png?url'
import sky4kUrl from '../assets/sky/starmap_4k.webp?url'
import sky8kUrl from '../assets/sky/starmap_8k.webp?url'

const ORDER: SceneId[] = SCENES
const JUMP_TOTAL = 2.5
const FADE_TOTAL = 0.5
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
  map: 9.0,
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T
const canvas = $<HTMLCanvasElement>('#gpu')
const poster = $<HTMLImageElement>('#poster')
const statsEl = $<HTMLOutputElement>('#stats')
const jumpBtn = $<HTMLButtonElement>('#jump')
const velInput = $<HTMLInputElement>('#vel')
let starK = PULSAR_K
const sceneBtns = [...document.querySelectorAll<HTMLButtonElement>('button[data-scene]')]

const DEBUG = new URLSearchParams(location.search).has('debug')
const POSTERS = import.meta.glob('../posters/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>
const POSTER_ALT: Record<SceneId, string> = {
  sol: 'Imagen fija del Sol con prominencias y corona',
  pulsar: 'Imagen fija de un púlsar con su haz de radiación',
  tierra: 'Imagen fija de la Tierra iluminada desde un costado',
  luna: 'Imagen fija de la Luna con cráteres',
  marte: 'Imagen fija de Marte rojizo con casquetes polares',
  jupiter: 'Imagen fija de Júpiter con bandas y sus lunas galileanas',
  saturno: 'Imagen fija de Saturno con sus anillos',
  neptuno: 'Imagen fija de Neptuno azul profundo',
  ftl: 'Imagen fija de estrellas alargadas durante un salto más rápido que la luz',
  map: 'Mapa del sistema solar con las paradas de la ruta',
}

// --- Settings -----------------------------------------------------------------
function safeStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
const store = createSettingsStore({
  storage: safeStorage(),
  reducedMotionQuery: window.matchMedia('(prefers-reduced-motion: reduce)'),
  webgpu: 'gpu' in navigator,
})
let initialTier: Tier = 'media' // adapter-based pick; also the ceiling for auto upgrades
let autoTier: Tier = initialTier
let autoState: AutoState | undefined
let exposureEv = 0 // debug
const resolve = () => resolveSettings(store.get(), store.getSystem(), autoTier, 2 ** exposureEv)
let R: Resolved = resolve()
const isReduced = () => R.motion === 'reduced'

// Sky map (NASA Deep Star Maps 2020): Baja = procedural only, Media = 4K,
// Alta/Ultra = 8K. Loaded lazily after the first frame; until a map is bound
// the procedural starfield shows. Baja binds the 1x1 placeholder.
type SkyKey = '4k' | '8k'
const SKY_URLS = { '4k': sky4kUrl, '8k': sky8kUrl } as const
const skyImages = new Map<SkyKey, SkyImage>()
const skyLoads = new Map<SkyKey, Promise<void>>()
let skyBound: SkyMapTier = 'none'
let skyUnlocked = false
const currentSkyTier = (): SkyMapTier => TIER_TABLE[R.tier].skyMap
function syncSky() {
  if (!renderer || !skyUnlocked || !R.sceneEnabled) return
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
      console.error(`sky map ${want}`, e)
    })
  skyLoads.set(want, p)
}
function afterFrame() {
  if (skyUnlocked) return
  skyUnlocked = true
  syncSky()
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))

type Timeline =
  | { kind: 'fade'; t0: number; from: SceneId; to: SceneId }
  | { kind: 'ftl'; t0: number; from: SceneId; to: SceneId }

let gpu: Gpu
let surface: Surface
let surfaceDprCap = 2
let renderer: Renderer | undefined
let ready = false
let pendingConfig: Resolved['render'] | undefined
let lastAutoTick = 0
let panel: SettingsPanel | undefined
let gpuTimer: Timer | undefined
let loop: FrameLoopHandle | undefined
let scene: SceneId = 'sol'
let tl: Timeline | undefined
let manualVel = 0
let simTime = 0
let scroll = 0
let lastNow = 0
let adaptEV = 0
let earthReady = false
let failedMessage = ''
const frameTimes: number[] = []
const gpuTimes: number[] = []
let lastSpans: Record<string, number> = {}
let pendingResize = false
let frozenU: number | undefined // test hook: pins the transition clock
let sunsetOn = false // test hook: camera with the Sun right behind the limb
let sunsetOffDeg: number | undefined
let transitOn = false // test hook: moon shadow fixed on Jupiter's disc
let transitTime = 0
let transitCamTime = 0

// Eye adaptation: when the exposure target changes, start from the previous
// scene's adaptation and relax toward the new one.
function adaptTo(from: SceneId, to: SceneId) {
  adaptEV = Math.max(-1, Math.min(1, Math.log2(LOOK[from].exposure / LOOK[to].exposure))) * 0.7
}

function stateAt(dt: number): RenderState {
  const st = stateAtRaw(dt)
  if (transitOn) {
    st.time = transitTime
    st.camTime = transitCamTime
  }
  return st
}

function stateAtRaw(dt: number): RenderState {
  adaptEV *= Math.exp(-dt / ADAPT_TAU)
  const st: RenderState = {
    time: simTime,
    dt,
    a: scene,
    mix: 0,
    flash: 0,
    velocity: scene === 'ftl' ? manualVel : 0,
    fovDeg: 70 + 25 * (scene === 'ftl' ? manualVel : 0),
    scroll,
    adaptEV,
    starK,
    pulsar: store.get().pulsar,
    sunset: sunsetOn,
    sunsetOffDeg,
  }
  if (!tl) return st
  const u = frozenU ?? (performance.now() - tl.t0) / 1000
  if (tl.kind === 'fade') {
    st.a = tl.from
    st.b = tl.to
    st.mix = smooth(0, FADE_TOTAL, u)
    st.velocity = 0
    if (u >= FADE_TOTAL) {
      scene = tl.to
      tl = undefined
      syncButtons()
      return stateAt(0)
    }
    return st
  }
  // FTL jump: ramp up, hold, ramp down, with one bright exit bloom at arrival.
  const up = smooth(0, 0.9, u) ** 3
  const down = 1 - (1 - smooth(1.6, JUMP_TOTAL, u)) ** 3
  const v = u < 1.6 ? up : 1 - down
  st.velocity = Math.max(v, 0)
  st.fovDeg = 70 + 25 * st.velocity + 14 * bump(u, 0.25, 0.22) - 8 * bump(u, 2.35, 0.2)
  st.flash = bump(u, 2.3, 0.12)
  if (tl.from !== 'ftl') {
    st.a = tl.from
    st.b = 'ftl'
    st.mix = smooth(0.1, 0.7, u)
    if (u > 0.7) {
      st.a = 'ftl'
      st.b = tl.to
      st.mix = smooth(1.9, 2.4, u)
    }
    if (u >= 1.6 && tl.to === 'ftl') st.b = undefined
  } else {
    st.a = 'ftl'
  }
  if (u >= JUMP_TOTAL) {
    scene = tl.to
    tl = undefined
    syncButtons()
    return stateAt(0)
  }
  return st
}

function syncButtons() {
  for (const b of sceneBtns)
    b.setAttribute('aria-pressed', String(b.dataset.scene === scene && !tl))
  velInput.disabled = scene !== 'ftl' || !!tl || !R.sceneEnabled
  jumpBtn.disabled = !!tl
  velInput.value = String(scene === 'ftl' ? manualVel : 0)
}

function stillState(): RenderState {
  return {
    time: transitOn ? transitTime : STILL_TIME[scene],
    dt: 0,
    a: scene,
    mix: 0,
    flash: 0,
    velocity: 0,
    fovDeg: 70,
    scroll: 3,
    starK,
    pulsar: store.get().pulsar,
    sunset: sunsetOn,
    sunsetOffDeg,
    ...(transitOn ? { camTime: transitCamTime } : {}),
  }
}

function renderStillOnce() {
  if (!renderer || !R.sceneEnabled) return
  const r = renderer
  vgpu.frame(gpu, (f) => r.render(f, surface, stillState()))
  afterFrame()
}

function showPoster() {
  poster.src = POSTERS[`../posters/${scene}.webp`] ?? ''
  poster.alt = POSTER_ALT[scene]
}

function changeScene(to: SceneId) {
  if (tl || to === scene) return
  if (!R.sceneEnabled) {
    // 3D off: swap the baked poster.
    scene = to
    syncButtons()
    showPoster()
    return
  }
  if (isReduced()) {
    // Reduced motion: CSS crossfade of the canvas, then one still frame.
    canvas.classList.add('fade')
    window.setTimeout(() => {
      scene = to
      syncButtons()
      renderStillOnce()
      canvas.classList.remove('fade')
    }, 420)
    return
  }
  adaptTo(scene, to)
  tl = { kind: 'fade', t0: performance.now(), from: scene, to }
  syncButtons()
}

function startJump() {
  if (tl) return
  const to: SceneId = scene === 'ftl' ? 'ftl' : scene === 'sol' ? 'pulsar' : 'sol'
  // "Saltar los viajes" (and reduced motion): no FTL, plain crossfade.
  if (!R.sceneEnabled || R.skipTravel) {
    changeScene(scene === 'ftl' ? 'sol' : to)
    return
  }
  tl = { kind: 'ftl', t0: performance.now(), from: scene, to }
  window.setTimeout(() => adaptTo('ftl', to), 1900)
  syncButtons()
}

function startLoop() {
  if (loop || !renderer || !ready || !R.sceneEnabled || isReduced() || document.hidden) return
  lastNow = performance.now()
  loop = vgpu.frameLoop(gpu, (f) => {
    const now = performance.now()
    const raw = (now - lastNow) / 1000
    lastNow = now
    const dt = Math.min(raw, 0.1)
    if (raw < 0.25) frameTimes.push(raw * 1000) // ignore stalls (tab switch, debugger)
    if (frameTimes.length > 90) frameTimes.shift()
    tickAuto(now)
    simTime += dt
    const st = stateAt(dt)
    scroll += dt * (0.3 + st.velocity * 9)
    if (pendingConfig) {
      renderer!.setConfig(pendingConfig)
      pendingConfig = undefined
    }
    if (pendingResize) {
      pendingResize = false
      renderer!.resize(surface.size)
    }
    renderer!.render(f, surface, st)
    afterFrame()
  })
}

// Automatic quality: feed the pure state machine ~4x per second.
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

function stopLoop() {
  loop?.stop()
  loop = undefined
}

function stats() {
  const n = frameTimes.length
  const ms = n ? frameTimes.reduce((a, b) => a + b, 0) / n : 0
  const g = gpuTimes.length ? gpuTimes.reduce((a, b) => a + b, 0) / gpuTimes.length : -1
  return {
    fps: ms ? 1000 / ms : 0,
    ms,
    gpuMs: g,
    spans: lastSpans,
    size: surface ? [...surface.size] : [0, 0],
    dpr: surface?.dpr ?? 0,
    scene,
    jumping: !!tl,
    earthReady,
    tier: R.tier,
    auto: R.auto,
  }
}

async function decode(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`texture ${url}: HTTP ${res.status}`)
  const blob = await res.blob()
  const bmp = await createImageBitmap(blob, {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0)
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data
  return { w: bmp.width, h: bmp.height, data: new Uint8Array(data.buffer) }
}

async function loadEarth() {
  const [day, night, ocean, clouds] = await Promise.all([
    decode(dayUrl),
    decode(nightUrl),
    decode(oceanUrl),
    decode(cloudsUrl),
  ])
  renderer?.setEarthImages(
    packEarth(day.data, night.data, day.w, day.h, ocean.data, ocean.w, ocean.h),
  )
  renderer?.setEarthClouds(packGrey(clouds.data, clouds.w, clouds.h))
  const urls: Record<PlanetTexKey, string> = {
    lunaTex: lunaUrl,
    lunaHeight: lunaHeightUrl,
    marsTex: marsUrl,
    marsHeight: marsHeightUrl,
    jupiterTex: jupiterUrl,
    saturnTex: saturnUrl,
    ringTex: ringsUrl,
    neptuneTex: neptuneUrl,
    ioTex: ioUrl,
    europaTex: europaUrl,
    ganymedeTex: ganymedeUrl,
    callistoTex: callistoUrl,
  }
  // One map at a time: each upload builds its mip chain on the CPU.
  for (const k of Object.keys(urls) as PlanetTexKey[]) {
    const im = await decode(urls[k])
    renderer?.setPlanetImages({ [k]: { width: im.w, height: im.h, rgba: im.data } })
  }
  earthReady = true
  if (isReduced()) renderStillOnce()
}

async function initGpu() {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  const canTime = !!adapter?.features.has('timestamp-query')
  const info = (adapter as unknown as { info?: Record<string, unknown> } | null)?.info ?? {}
  const hints: AdapterHints = {
    vendor: info.vendor as string | undefined,
    architecture: info.architecture as string | undefined,
    device: info.device as string | undefined,
    description: info.description as string | undefined,
    isFallback: (adapter as unknown as { isFallbackAdapter?: boolean } | null)?.isFallbackAdapter,
    maxTextureDimension2D: adapter?.limits.maxTextureDimension2D,
    maxStorageBufferBindingSize: adapter?.limits.maxStorageBufferBindingSize,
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

function makeSurface(cap: number) {
  surfaceDprCap = cap
  surface = vgpu.surface(gpu, canvas, { dpr: [1, cap] })
  surface.onResize(() => {
    pendingResize = true
    if (isReduced())
      requestAnimationFrame(() => {
        renderer?.resize(surface.size)
        renderStillOnce()
      })
  })
}

let rendererPromise: Promise<void> | undefined
const ensureRenderer = () => (rendererPromise ??= initRenderer())

async function initRenderer() {
  try {
    const { g, canTime, hints } = await initGpu()
    gpu = g
    initialTier = pickInitialTier(hints)
    autoTier = initialTier
    autoState = initAuto(initialTier, performance.now())
    R = resolve()
    if (canTime) {
      gpuTimer = vgpu.timer(gpu)
      gpuTimer.onResults((spans) => {
        lastSpans = spans
        const total = Object.values(spans).reduce((a, b) => a + b, 0)
        gpuTimes.push(total)
        if (gpuTimes.length > 90) gpuTimes.shift()
      })
    }
    makeSurface(R.render.dprCap)
    renderer = createRenderer(vgpu, gpu, shaders, {
      size: surface.size,
      timer: gpuTimer,
      config: R.render,
    })
    await renderer.prewarm(surface)
    ready = true
    loadEarth().catch((e) => console.error('earth textures', e))
    syncButtons()
    if (isReduced()) renderStillOnce()
    else startLoop()
  } catch (err) {
    console.error(err)
    failedMessage = `No se pudo iniciar WebGPU: ${(err as Error)?.message ?? err}`
    store.setSystem({ webgpu: false })
  }
}

// Reconcile everything that depends on settings. Idempotent; called on every change.
function applyState() {
  applyStateInner()
  panel?.refresh()
}

function applyStateInner() {
  const prev = R
  if (store.get().quality === 'auto' && !prev.auto && autoState) {
    // Back to automatic: restart from the adapter pick.
    autoTier = initialTier
    autoState = initAuto(initialTier, performance.now())
  }
  R = resolve()

  poster.hidden = R.sceneEnabled
  const fb = $('#fallback')
  fb.hidden = !(R.sceneBlockedReason && failedMessage)
  fb.textContent = failedMessage

  if (!R.sceneEnabled) {
    if (tl) {
      scene = tl.to
      tl = undefined
    }
    stopLoop()
    showPoster()
    syncButtons()
    return
  }
  syncButtons()
  if (!ready) {
    void ensureRenderer()
    return
  }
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
  if (!renderer) return
  if (R.render.dprCap !== surfaceDprCap) {
    surface.dispose()
    makeSurface(R.render.dprCap)
    pendingResize = true
  }
  if (loop) {
    pendingConfig = R.render
  } else {
    renderer.setConfig(R.render)
    renderer.resize(surface.size)
    pendingResize = false
  }
}

async function main() {
  const hud = $('#hud')
  panel = createSettingsPanel({
    store,
    resolved: () => R,
    opener: $('#open-settings'),
    host: document.body,
    inertTargets: [hud],
    debug: DEBUG
      ? {
          getExposureEv: () => exposureEv,
          setExposureEv: (ev) => {
            exposureEv = ev
            applyState()
          },
        }
      : undefined,
  })
  statsEl.hidden = !DEBUG

  store.subscribe(() => applyState())
  for (const b of sceneBtns)
    b.addEventListener('click', () => changeScene(b.dataset.scene as SceneId))
  jumpBtn.addEventListener('click', startJump)
  velInput.addEventListener('input', () => {
    manualVel = Number(velInput.value)
  })
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    if (panel?.isOpen() || (e.target as HTMLElement)?.tagName === 'INPUT') return
    const i = ORDER.indexOf(tl ? tl.to : scene)
    changeScene(ORDER[(i + (e.key === 'ArrowRight' ? 1 : ORDER.length - 1)) % ORDER.length]!)
  })
  document.addEventListener('visibilitychange', () => (document.hidden ? stopLoop() : startLoop()))

  if (DEBUG) {
    window.setInterval(() => {
      const s = stats()
      const gpuTxt = s.gpuMs >= 0 ? ` · GPU ${s.gpuMs.toFixed(2)} ms` : ''
      statsEl.value = !R.sceneEnabled
        ? 'escena 3D desactivada'
        : isReduced()
          ? 'movimiento reducido: cuadro fijo'
          : `${R.tier}${R.auto ? ' (auto)' : ''} · ${s.fps.toFixed(0)} fps · ${s.ms.toFixed(1)} ms${gpuTxt} · ${s.size[0]}x${s.size[1]}`
    }, 250)
  }

  Object.assign(window, {
    __spike: {
      get ready() {
        return ready || !R.sceneEnabled
      },
      setScene: changeScene,
      jump: startJump,
      stats,
      setVelocity: (v: number) => (manualVel = v),
      setStarK: (k: number) => {
        starK = k
        store.update({ pulsar: { tempK: k } })
      },
      setTime: (t: number) => (simTime = t),
      erupt: () => renderer?.triggerEruption(),
      freezeTransition: (u?: number) => (frozenU = u),
      // sunset('tierra' | 'marte' | 'jupiter' | 'saturno' | 'neptuno' | 'earth', offDeg?):
      // switch to that body and put the camera so the Sun sits right behind its limb
      // (offDeg = how far inside the geometric limb the Sun centre is). sunset(null) restores.
      sunset: (body: string | null, offDeg?: number) => {
        if (!body) {
          sunsetOn = false
          sunsetOffDeg = undefined
          return
        }
        const id = (body === 'earth' ? 'tierra' : body) as SceneId
        if (id !== scene) changeScene(id)
        sunsetOn = true
        sunsetOffDeg = offDeg
      },
      // transit(moonIndex 0..3): freeze time + camera with that Galilean moon's
      // shadow on Jupiter's disc; transit(null) restores the live loop.
      transit: (moonIndex: number | null) => {
        if (moonIndex === null) {
          transitOn = false
          return
        }
        const t = findMoonTransit(moonIndex)
        transitOn = true
        transitTime = t.time
        transitCamTime = t.camTime
        simTime = t.time
        if (scene !== 'jupiter') changeScene('jupiter')
      },
      // Screen-space geometry of the framed body (CSS px, relative to the canvas).
      bodyScreen: () => renderer?.getBodyScreen() ?? null,
      store,
      resolved: () => R,
      autoState: () => autoState,
      initialTier: () => initialTier,
    },
  })

  syncButtons()
  applyState()
}

main().catch((err) => {
  console.error(err)
  $('#fallback').hidden = false
  $('#fallback').textContent = `Error: ${err?.message ?? err}`
})
