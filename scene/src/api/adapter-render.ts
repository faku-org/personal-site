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
import { capabilities, framed, type AdapterState } from './adapter-state'
import type { FallbackReason } from './contract'

export interface RenderApi {
  applyState: () => void
  applyRenderConfig: () => void
  onVisibility: () => void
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

function makeSurface(s: AdapterState, cap: number) {
  if (!s.gpu || !s.canvas) return
  s.orbitApi.measureCss()
  s.surfaceDprCap = cap
  const surf = vgpu.surface(s.gpu, s.canvas, { dpr: [1, cap] })
  s.surface = surf
  surf.onResize(() => {
    s.pendingResize = true
    s.orbitApi.measureCss()
    if (isReduced(s))
      requestAnimationFrame(() => {
        s.renderer?.resize(surf.size)
        s.tripApi.renderStillOnce()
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

async function loadPlanetTex(s: AdapterState, k: PlanetTexKey): Promise<boolean> {
  const im = await decodeTexture({ kind: 'rgba', url: PLANET_URLS[k] })
  if (s.disposed) return false
  if (im.kind === 'rgba') {
    s.renderer?.setPlanetImages({
      [k]: { width: im.width, height: im.height, rgba: im.rgba, mips: im.mips },
    })
  }
  if (k === MAP_FIRST[MAP_FIRST.length - 1]) {
    // Clouds next: the map's Earth wears them, the rest of the planets can wait for them.
    const c = await decodeTexture({ kind: 'grey', url: EARTH_URLS.clouds })
    if (s.disposed) return false
    if (c.kind === 'grey') s.renderer?.setEarthClouds(c)
    s.emit({ type: 'loaded', what: 'textures' })
    if (isReduced(s)) s.tripApi.renderStillOnce()
  }
  return true
}

async function loadPlanetOrder(s: AdapterState, order: readonly PlanetTexKey[]) {
  let chain: Promise<boolean> = Promise.resolve(true)
  for (const k of order) chain = chain.then((ok) => ok && loadPlanetTex(s, k))
  return chain
}

// Decoding, channel packing and mip chains run in a worker (textures.ts); the main thread only
// uploads the finished levels. One texture at a time keeps the memory peak low on phones.
async function loadTextures(s: AdapterState) {
  const e = await decodeTexture({
    kind: 'earth',
    day: EARTH_URLS.day,
    night: EARTH_URLS.night,
    ocean: EARTH_URLS.ocean,
  })
  if (s.disposed) return
  if (e.kind === 'earth') s.renderer?.setEarthImages(e)
  const keys = Object.keys(PLANET_URLS) as PlanetTexKey[]
  const order = [...MAP_FIRST, ...keys.filter((k) => !MAP_FIRST.includes(k))]
  const alive = await loadPlanetOrder(s, order)
  if (!alive || s.disposed) return
  if (isReduced(s)) s.tripApi.renderStillOnce()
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

// The view the page opens on first (the map, or the deep-linked body; the FTL tunnel too when
// the first-load arrival is waiting); the other scenes compile in the background.
function firstScenes(s: AdapterState): SceneId[] {
  const first: SceneId[] = [framed(s)]
  if (s.pendingArrival || s.trip) first.push('ftl', SCENE_OF[s.pendingArrival?.body ?? s.body])
  return first
}

function finishStartup(s: AdapterState) {
  s.ready = true
  if (s.phase === 'booting') s.phase = s.trip ? 'traveling' : 'idle'
  s.emit({ type: 'ready', capabilities: capabilities(s) })
  s.tripApi.flushArrival()
  loadTextures(s).catch((e) => console.error('[scene] textures', e))
  if (isReduced(s)) s.tripApi.renderStillOnce()
  else s.tripApi.startLoop()
}

function startFailure(s: AdapterState, err: unknown) {
  console.error('[scene]', err)
  s.failed = { reason: 'error', message: (err as Error)?.message ?? String(err) }
  s.store.setSystem({ webgpu: false })
}

async function startRenderer(s: AdapterState) {
  try {
    const { g, canTime, hints } = await initGpu()
    if (s.disposed) {
      g.dispose()
      return
    }
    s.gpu = g
    s.initialTier = pickInitialTier(hints)
    s.autoTier = s.initialTier
    s.autoState = initAuto(s.initialTier, performance.now())
    s.R = resolveSettings(s.store.get(), s.store.getSystem(), s.autoTier)
    setupGpuTimer(s, g, canTime)
    makeSurface(s, s.R.render.dprCap)
    if (!s.surface) throw new Error('no surface')
    s.renderer = createRenderer(vgpu, g, shaders, {
      size: s.surface.size,
      timer: s.gpuTimer,
      config: s.R.render,
    })
    await s.renderer.prewarm(s.surface, firstScenes(s))
    finishStartup(s)
  } catch (err) {
    startFailure(s, err)
  }
}

function applyRenderConfig(s: AdapterState) {
  if (!s.renderer || !s.surface) return
  if (s.R.render.dprCap !== s.surfaceDprCap) {
    s.surface.dispose()
    makeSurface(s, s.R.render.dprCap)
    s.pendingResize = true
  }
  if (s.loop) {
    s.pendingConfig = s.R.render
  } else if (s.surface) {
    s.renderer.setConfig(s.R.render)
    s.renderer.resize(s.surface.size)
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
  s.sky.sync()
}

export function createRenderApi(s: AdapterState): RenderApi {
  const onVisibility = () => (document.hidden ? s.tripApi.stopLoop() : s.tripApi.startLoop())
  return {
    applyState: () => applyState(s),
    applyRenderConfig: () => applyRenderConfig(s),
    onVisibility,
  }
}
