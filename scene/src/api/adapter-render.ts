// GPU startup, texture loading, resize and settings reconciliation of the scene controller.
import * as vgpu from 'vgpu'
import type { InitOptions } from 'vgpu'
import { createRenderer, REQUIRED_LIMITS, type PlanetTexKey, type SceneId } from '../renderer'
import { shaders } from '../shaders-browser'
import { pickInitialTier, resolveSettings } from '../settings/apply'
import { initAuto } from '../settings/auto'
import { readAdapter } from '../gpu-hints'
import { EARTH_URLS, PLANET_URLS } from './assets'
import { decodeTexture } from './textures'
import { SCENE_OF } from './body-scene'
import { capabilities, type AdapterState } from './adapter-state'
import type { BodyId, FallbackReason } from './contract'

export interface RenderApi {
  applyState: () => void
  applyRenderConfig: () => void
  onVisibility: () => void
}

type TexKey = 'earth' | 'clouds' | `planet:${PlanetTexKey}`
type LoadStep = 'engine' | 'shaders' | 'first-frame' | 'system'

const planet = (k: PlanetTexKey): TexKey => `planet:${k}`

// Lazy textures: every scene only loads the maps it actually draws. `map` skips the Galilean moons.
const SCENE_TEXTURES: Record<SceneId, readonly TexKey[]> = {
  sol: [],
  ftl: [],
  tierra: ['earth', 'clouds'],
  luna: ['earth', 'clouds', planet('lunaTex'), planet('lunaHeight')],
  marte: [planet('marsTex'), planet('marsHeight')],
  jupiter: [
    planet('jupiterTex'),
    planet('ioTex'),
    planet('europaTex'),
    planet('ganymedeTex'),
    planet('callistoTex'),
  ],
  saturno: [planet('saturnTex'), planet('ringTex')],
  neptuno: [planet('neptuneTex')],
  map: [
    'earth',
    'clouds',
    planet('lunaTex'),
    planet('lunaHeight'),
    planet('marsTex'),
    planet('marsHeight'),
    planet('jupiterTex'),
    planet('saturnTex'),
    planet('ringTex'),
    planet('neptuneTex'),
  ],
}

function texturesFor(id: SceneId): readonly TexKey[] {
  const known = SCENE_TEXTURES[id]
  if (known) return known
  // Unknown scenes: fall back to every planet map in PLANET_URLS.
  return (Object.keys(PLANET_URLS) as PlanetTexKey[]).map(planet)
}

function reportLoading(s: AdapterState, step: LoadStep, progress: number) {
  s.emit({ type: 'loading', step, progress: Math.max(0, Math.min(1, progress)) })
}

function isReduced(s: AdapterState) {
  return s.R.motion === 'reduced'
}

function fallbackReason(s: AdapterState): FallbackReason | null {
  if (s.failed) return s.failed.reason
  if (s.R.sceneBlockedReason) return 'no-webgpu'
  if (!s.R.sceneEnabled) return 'disabled'
  return null
}

// Pixel size of the renderer's internal targets: CSS size * min(devicePixelRatio, quality cap).
// The canvas surface itself stays untouched at `dpr: [1, 2]`; the composite pass writes fullscreen
// to it, so only the offscreen targets follow the cap.
function targetSize(s: AdapterState, cap: number): readonly [number, number] {
  const canvas = s.canvas
  const w = canvas && canvas.clientWidth > 0 ? canvas.clientWidth : s.cssW
  const h = canvas && canvas.clientHeight > 0 ? canvas.clientHeight : s.cssH
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  const dpr = Math.min(rawDpr, cap)
  return [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))]
}

// One live surface per canvas, created once: disposing/recreating it on automatic quality changes
// invalidates the canvas context under the frame loop (the scene froze). Config changes only resize
// the renderer's internal targets.
function makeSurface(s: AdapterState) {
  if (!s.gpu || !s.canvas || s.surface) return
  s.orbitApi.measureCss()
  const surf = vgpu.surface(s.gpu, s.canvas, { dpr: [1, 2] })
  s.surface = surf
  s.surfaceDprCap = s.R.render.dprCap
  surf.onResize(() => {
    s.orbitApi.measureCss()
    requestAnimationFrame(() => {
      if (!s.renderer || !s.surface || s.disposed || !s.ready) return
      s.renderer.resize(targetSize(s, s.R.render.dprCap))
      if (isReduced(s)) s.tripApi.renderStillOnce()
    })
  })
}

// Textures can be requested before startRenderer finishes (a deep link or a trip queued during
// boot): decode in parallel, then wait for the renderer so the upload is never dropped.
const rendererWaiters = new WeakMap<AdapterState, Array<() => void>>()

function waitForRenderer(s: AdapterState): Promise<void> {
  if (s.renderer || s.disposed || s.failed) return Promise.resolve()
  return new Promise((resolve) => {
    const list = rendererWaiters.get(s) ?? []
    list.push(resolve)
    rendererWaiters.set(s, list)
  })
}

function wakeRendererWaiters(s: AdapterState) {
  const list = rendererWaiters.get(s)
  if (!list) return
  rendererWaiters.delete(s)
  for (const wake of list) wake()
}

async function loadTexture(s: AdapterState, key: TexKey): Promise<boolean> {
  if (key === 'earth') {
    const e = await decodeTexture({
      kind: 'earth',
      day: EARTH_URLS.day,
      night: EARTH_URLS.night,
      ocean: EARTH_URLS.ocean,
    })
    await waitForRenderer(s)
    if (s.disposed || !s.renderer) return false
    if (e.kind === 'earth') {
      s.renderer.setEarthImages(e)
      return true
    }
    return false
  }
  if (key === 'clouds') {
    const c = await decodeTexture({ kind: 'grey', url: EARTH_URLS.clouds })
    await waitForRenderer(s)
    if (s.disposed || !s.renderer) return false
    if (c.kind === 'grey') {
      s.renderer.setEarthClouds(c)
      return true
    }
    return false
  }
  const k = key.slice('planet:'.length) as PlanetTexKey
  const im = await decodeTexture({ kind: 'rgba', url: PLANET_URLS[k] })
  await waitForRenderer(s)
  if (s.disposed || !s.renderer) return false
  if (im.kind === 'rgba') {
    s.renderer.setPlanetImages({
      [k]: { width: im.width, height: im.height, rgba: im.rgba, mips: im.mips },
    })
    return true
  }
  return false
}

const texturedScenes = new WeakMap<AdapterState, Set<SceneId>>()

function texturedSceneSet(s: AdapterState): Set<SceneId> {
  let set = texturedScenes.get(s)
  if (!set) {
    set = new Set()
    texturedScenes.set(s, set)
  }
  return set
}

function progressOf(s: AdapterState, needs: readonly TexKey[]): number {
  if (!needs.length) return 1
  let done = 0
  for (const k of needs) if (s.texLoaded.has(k)) done += 1
  return done / needs.length
}

// Decoding, channel packing and mip chains run in a worker (textures.ts); the main thread only
// uploads the finished levels. One texture at a time keeps the memory peak low on phones, tasks are
// deduplicated by key across scenes and skipped once loaded (or disposed).
async function applyTexture(s: AdapterState, key: TexKey): Promise<void> {
  if (s.disposed || s.texLoaded.has(key)) return
  try {
    const applied = await loadTexture(s, key)
    if (applied && !s.disposed) s.texLoaded.add(key)
  } catch (e) {
    console.error(`[scene] texture ${key}`, e)
  }
}

function ensureTextureTask(s: AdapterState, key: TexKey, needs: readonly TexKey[]): Promise<void> {
  const existing = s.texTasks.get(key)
  if (existing) return existing
  let tracked: Promise<void>
  tracked = s.texChain
    .then(() => applyTexture(s, key))
    .finally(() => {
      if (s.texTasks.get(key) === tracked) s.texTasks.delete(key)
      if (!s.disposed) reportLoading(s, 'system', progressOf(s, needs))
    })
  s.texChain = tracked.catch(() => {})
  s.texTasks.set(key, tracked)
  return tracked
}

function finishMapTextures(s: AdapterState) {
  if (s.disposed) return
  const done = texturedSceneSet(s)
  if (done.has('map')) return
  done.add('map')
  s.emit({ type: 'loaded', what: 'textures' })
  if (isReduced(s)) s.tripApi.renderStillOnce()
}

async function ensureTextures(s: AdapterState, id: SceneId): Promise<void> {
  if (s.disposed) return
  const needs = texturesFor(id)
  if (!needs.length) return
  reportLoading(s, 'system', progressOf(s, needs))
  const waits: Promise<void>[] = []
  for (const key of needs) {
    if (!s.texLoaded.has(key)) waits.push(ensureTextureTask(s, key, needs))
  }
  await Promise.all(waits)
  if (id === 'map') finishMapTextures(s)
}

async function initGpu() {
  const raw = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  if (!raw) throw new Error('no WebGPU adapter')
  const { canTime, hints } = readAdapter(raw as never)
  const g = await vgpu.init({
    requiredLimits: REQUIRED_LIMITS,
    ...(canTime ? { requiredFeatures: ['timestamp-query'] } : {}),
  } as InitOptions)
  return { g, canTime, hints }
}

function setupGpuTimer(s: AdapterState, g: AdapterState['gpu'], canTime: boolean) {
  if (!canTime || !g) return
  s.gpuTimer = vgpu.timer(g)
  s.gpuTimer.onResults((spans) => {
    const total = Object.values(spans).reduce((a, b) => a + b, 0)
    s.gpuTimes.push(total)
    if (s.gpuTimes.length > 90) s.gpuTimes.shift()
  })
}

// The view the page opens on first: the map (every body view is the map camera parked at a body) and
// the body's own pipelines (the Sun's plasma); the FTL tunnel too when the
// first-load arrival is waiting. The other scenes compile in the background.
function firstScenes(s: AdapterState): SceneId[] {
  const first: SceneId[] = ['map', SCENE_OF[s.pendingArrival?.body ?? s.body]]
  if (s.pendingArrival || s.trip) first.push('ftl')
  return first
}

function finishStartup(s: AdapterState) {
  s.ready = true
  if (s.phase === 'booting') s.phase = s.trip ? 'traveling' : 'idle'
  s.emit({ type: 'ready', capabilities: capabilities(s) })
  s.tripApi.flushArrival()
  // Lazy textures: only the initial scene's maps, on demand (none for Sol/FTL).
  if (!s.disposed) {
    void ensureTextures(s, SCENE_OF[s.body]).catch((e) => console.error('[scene] textures', e))
  }
  s.renderer?.resize(targetSize(s, s.R.render.dprCap))
  if (isReduced(s)) s.tripApi.renderStillOnce()
  else s.tripApi.startLoop()
}

function startFailure(s: AdapterState, err: unknown) {
  console.error('[scene]', err)
  s.failed = { reason: 'error', message: (err as Error)?.message ?? String(err) }
  wakeRendererWaiters(s)
  s.store.setSystem({ webgpu: false })
}

// Request the framed scene's maps on first use, whatever path entered it (map, route link, trip).
const requestedScenes = new WeakMap<AdapterState, Set<SceneId>>()

function requestSceneTextures(s: AdapterState, id: SceneId) {
  if (s.disposed) return
  let set = requestedScenes.get(s)
  if (!set) {
    set = new Set()
    requestedScenes.set(s, set)
  }
  if (set.has(id)) return
  set.add(id)
  void ensureTextures(s, id).catch((e) => console.error('[scene] textures', e))
}

async function startRenderer(s: AdapterState) {
  try {
    reportLoading(s, 'engine', 0.05)
    const { g, canTime, hints } = await initGpu()
    reportLoading(s, 'engine', 0.65)
    if (s.disposed) {
      g.dispose()
      wakeRendererWaiters(s)
      return
    }
    s.gpu = g
    s.initialTier = pickInitialTier(hints)
    s.autoTier = s.initialTier
    s.autoState = initAuto(s.initialTier, performance.now())
    s.R = resolveSettings(s.store.get(), s.store.getSystem(), s.autoTier)
    setupGpuTimer(s, g, canTime)
    makeSurface(s)
    if (!s.surface) throw new Error('no surface')
    reportLoading(s, 'shaders', 0.15)
    const renderer = createRenderer(vgpu, g, shaders, {
      size: targetSize(s, s.R.render.dprCap),
      timer: s.gpuTimer,
      config: s.R.render,
    })
    s.renderer = renderer
    const drawFrame = renderer.render
    renderer.render = (f, out, st) => {
      // The body in view first (its moons and rings), then the rest of the system.
      const focus = st.map?.focus?.id
      if (focus) requestSceneTextures(s, SCENE_OF[focus as BodyId])
      requestSceneTextures(s, st.a)
      if (st.b) requestSceneTextures(s, st.b)
      return drawFrame(f, out, st)
    }
    wakeRendererWaiters(s)
    await renderer.prewarm(s.surface, firstScenes(s))
    reportLoading(s, 'first-frame', 0.3)
    finishStartup(s)
  } catch (err) {
    startFailure(s, err)
  }
}

function applyRenderConfig(s: AdapterState) {
  if (!s.renderer || !s.surface) return
  const cap = s.R.render.dprCap
  s.surfaceDprCap = cap
  if (s.loop) {
    s.pendingConfig = s.R.render
    requestAnimationFrame(() => {
      if (!s.renderer || s.disposed) return
      s.renderer.resize(targetSize(s, s.R.render.dprCap))
    })
  } else {
    s.renderer.setConfig(s.R.render)
    s.renderer.resize(targetSize(s, cap))
    s.pendingResize = false
  }
}

function resetAutoOnResume(s: AdapterState, prev: AdapterState['R']) {
  if (s.store.get().quality === 'auto' && !prev.auto && s.autoState) {
    s.autoTier = s.initialTier
    s.autoState = initAuto(s.initialTier, performance.now())
  }
}

function disableScene(s: AdapterState) {
  if (s.trip) s.tripApi.finishTrip(false)
  s.tripApi.stopLoop()
  if (s.phase === 'booting') s.phase = 'idle'
  s.tripApi.flushArrival()
  const reason = fallbackReason(s)
  if (reason) s.emit({ type: 'fallback', reason, message: s.failed?.message })
}

function syncMotionLoop(s: AdapterState, prev: AdapterState['R']) {
  if (isReduced(s) !== (prev.motion === 'reduced') || !prev.sceneEnabled) {
    s.tripApi.stopLoop()
    if (isReduced(s)) s.tripApi.renderStillOnce()
    else s.tripApi.startLoop()
  } else if (isReduced(s) && !s.loop) {
    s.tripApi.renderStillOnce()
  }
}

function applyState(s: AdapterState) {
  const prev = s.R
  resetAutoOnResume(s, prev)
  s.R = resolveSettings(s.store.get(), s.store.getSystem(), s.autoTier)
  s.emit({ type: 'resolved', resolved: s.R })
  if (!s.canvas) return
  if (!s.R.sceneEnabled) {
    disableScene(s)
    return
  }
  if (!s.ready) {
    s.initPromise ??= startRenderer(s)
    return
  }
  if (!prev.sceneEnabled) s.emit({ type: 'ready', capabilities: capabilities(s) })
  if (JSON.stringify(s.R.render) !== JSON.stringify(prev.render)) applyRenderConfig(s)
  syncMotionLoop(s, prev)
}

export function createRenderApi(s: AdapterState): RenderApi {
  const onVisibility = () => (document.hidden ? s.tripApi.stopLoop() : s.tripApi.startLoop())
  s.ensureTextures = (id) => ensureTextures(s, id)
  return {
    applyState: () => applyState(s),
    applyRenderConfig: () => applyRenderConfig(s),
    onVisibility,
  }
}
