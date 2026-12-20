// Render loop, GPU startup and settings reconciliation of the standalone debug page.
import * as vgpu from 'vgpu'
import type { InitOptions } from 'vgpu'
import { createRenderer, packEarth, packGrey, REQUIRED_LIMITS, type PlanetTexKey } from './renderer'
import { shaders } from './shaders-browser'
import { pickInitialTier, type Resolved } from './settings/apply'
import { initAuto } from './settings/auto'
import { createAutoTicker } from './settings/auto-tick'
import { readAdapter } from './gpu-hints'
import { EARTH_URLS, PLANET_URLS } from './api/assets'
import { decodeImage, type MainState } from './main-state'

function startLoop(s: MainState) {
  if (s.loop || !s.renderer || !s.ready || !s.R.sceneEnabled || s.isReduced() || document.hidden)
    return
  s.lastNow = performance.now()
  s.loop = vgpu.frameLoop(s.gpu, (f) => {
    const now = performance.now()
    const raw = (now - s.lastNow) / 1000
    s.lastNow = now
    const dt = Math.min(raw, 0.1)
    if (raw < 0.25) s.frameTimes.push(raw * 1000) // ignore stalls (tab switch, debugger)
    if (s.frameTimes.length > 90) s.frameTimes.shift()
    s.tickAuto(now)
    s.simTime += dt
    const st = s.stateAt(dt)
    s.scroll += dt * (0.3 + st.velocity * 9)
    if (s.pendingConfig) {
      s.renderer!.setConfig(s.pendingConfig)
      s.pendingConfig = undefined
    }
    if (s.pendingResize) {
      s.pendingResize = false
      s.renderer!.resize(targetSize(s, s.R.render.dprCap))
    }
    s.renderer!.render(f, s.surface, st)
    s.afterFrame()
  })
}

function stopLoop(s: MainState) {
  s.loop?.stop()
  s.loop = undefined
}

function stats(s: MainState) {
  const n = s.frameTimes.length
  const ms = n ? s.frameTimes.reduce((a, b) => a + b, 0) / n : 0
  const g = s.gpuTimes.length ? s.gpuTimes.reduce((a, b) => a + b, 0) / s.gpuTimes.length : -1
  return {
    fps: ms ? 1000 / ms : 0,
    ms,
    gpuMs: g,
    spans: s.lastSpans,
    size: s.surface ? [...s.surface.size] : [0, 0],
    dpr: s.surface?.dpr ?? 0,
    scene: s.scene,
    jumping: !!s.tl,
    earthReady: s.earthReady,
    tier: s.R.tier,
    auto: s.R.auto,
  }
}

async function loadPlanet(s: MainState, k: PlanetTexKey, url: string) {
  const im = await decodeImage(url)
  s.renderer?.setPlanetImages({ [k]: { width: im.w, height: im.h, rgba: im.data } })
}

async function loadEarth(s: MainState) {
  const [day, night, ocean, clouds] = await Promise.all([
    decodeImage(EARTH_URLS.day),
    decodeImage(EARTH_URLS.night),
    decodeImage(EARTH_URLS.ocean),
    decodeImage(EARTH_URLS.clouds),
  ])
  s.renderer?.setEarthImages(
    packEarth(day.data, night.data, day.w, day.h, ocean.data, ocean.w, ocean.h),
  )
  s.renderer?.setEarthClouds(packGrey(clouds.data, clouds.w, clouds.h))
  // One map at a time: each upload builds its mip chain on the CPU.
  const keys = Object.keys(PLANET_URLS) as PlanetTexKey[]
  await keys.reduce(
    (chain, k) => chain.then(() => loadPlanet(s, k, PLANET_URLS[k])),
    Promise.resolve(),
  )
  s.earthReady = true
  if (s.isReduced()) s.renderStillOnce()
}

async function initGpu() {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  const { canTime, hints } = readAdapter(adapter as never)
  const g = await vgpu.init({
    requiredLimits: REQUIRED_LIMITS,
    ...(canTime ? { requiredFeatures: ['timestamp-query'] } : {}),
  } as InitOptions)
  return { g, canTime, hints }
}

// Pixel size of the renderer's internal targets: CSS size * min(devicePixelRatio, quality cap).
// The canvas surface is created once at `dpr: [1, 2]` and never disposed/recreated on config
// changes (one live surface per canvas; disposing it invalidates the context under the loop).
function targetSize(s: MainState, cap: number): readonly [number, number] {
  const canvas = s.canvas
  const w = canvas && canvas.clientWidth > 0 ? canvas.clientWidth : 1
  const h = canvas && canvas.clientHeight > 0 ? canvas.clientHeight : 1
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  const dpr = Math.min(rawDpr, cap)
  return [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))]
}

function makeSurface(s: MainState, cap: number) {
  if (s.surface) return
  s.surface = vgpu.surface(s.gpu, s.canvas, { dpr: [1, 2] })
  s.surfaceDprCap = cap
  s.surface.onResize(() => {
    if (!s.isReduced()) {
      s.pendingResize = true
      return
    }
    requestAnimationFrame(() => {
      if (!s.renderer || !s.ready) return
      s.renderer.resize(targetSize(s, s.R.render.dprCap))
      s.renderStillOnce()
    })
  })
}

async function initRenderer(s: MainState) {
  try {
    const { g, canTime, hints } = await initGpu()
    s.gpu = g
    s.initialTier = pickInitialTier(hints)
    s.autoTier = s.initialTier
    s.autoState = initAuto(s.initialTier, performance.now())
    s.R = s.resolve()
    if (canTime) {
      s.gpuTimer = vgpu.timer(s.gpu)
      s.gpuTimer.onResults((spans) => {
        s.lastSpans = spans
        const total = Object.values(spans).reduce((a, b) => a + b, 0)
        s.gpuTimes.push(total)
        if (s.gpuTimes.length > 90) s.gpuTimes.shift()
      })
    }
    makeSurface(s, s.R.render.dprCap)
    s.renderer = createRenderer(vgpu, s.gpu, shaders, {
      size: targetSize(s, s.R.render.dprCap),
      timer: s.gpuTimer,
      config: s.R.render,
    })
    await s.renderer.prewarm(s.surface)
    s.renderer.resize(targetSize(s, s.R.render.dprCap))
    s.ready = true
    loadEarth(s).catch((e) => console.error('earth textures', e))
    s.syncButtons()
    if (s.isReduced()) s.renderStillOnce()
    else s.startLoop()
  } catch (err) {
    console.error(err)
    s.failedMessage = `No se pudo iniciar WebGPU: ${(err as Error)?.message ?? err}`
    s.store.setSystem({ webgpu: false })
  }
}

function ensureRenderer(s: MainState) {
  s.rendererPromise ??= initRenderer(s)
  return s.rendererPromise
}

function resetAutoOnResume(s: MainState, prev: Resolved) {
  if (s.store.get().quality === 'auto' && !prev.auto && s.autoState) {
    // Back to automatic: restart from the adapter pick.
    s.autoTier = s.initialTier
    s.autoState = initAuto(s.initialTier, performance.now())
  }
}

function disableScene(s: MainState) {
  if (s.tl) {
    s.scene = s.tl.to
    s.tl = undefined
  }
  s.stopLoop()
  s.showPoster()
  s.syncButtons()
}

function syncMotionLoop(s: MainState, prev: Resolved) {
  if (s.isReduced() !== (prev.motion === 'reduced') || !prev.sceneEnabled) {
    s.stopLoop()
    if (s.isReduced()) s.renderStillOnce()
    else s.startLoop()
  } else if (s.isReduced() && !s.loop) {
    s.renderStillOnce()
  }
}

function applyStateInner(s: MainState) {
  const prev = s.R
  resetAutoOnResume(s, prev)
  s.R = s.resolve()

  s.poster.hidden = s.R.sceneEnabled
  const fb = document.querySelector('#fallback') as HTMLElement
  fb.hidden = !(s.R.sceneBlockedReason && s.failedMessage)
  fb.textContent = s.failedMessage

  if (!s.R.sceneEnabled) {
    disableScene(s)
    return
  }
  s.syncButtons()
  if (!s.ready) {
    void ensureRenderer(s)
    return
  }
  if (JSON.stringify(s.R.render) !== JSON.stringify(prev.render)) s.applyRenderConfig()
  syncMotionLoop(s, prev)
}

function applyState(s: MainState) {
  applyStateInner(s)
  s.panel?.refresh()
}

function applyRenderConfig(s: MainState) {
  if (!s.renderer || !s.surface) return
  const cap = s.R.render.dprCap
  s.surfaceDprCap = cap
  if (s.loop) {
    s.pendingConfig = s.R.render
    s.pendingResize = true
  } else {
    s.renderer.setConfig(s.R.render)
    s.renderer.resize(targetSize(s, cap))
    s.pendingResize = false
  }
}

export function installRender(s: MainState) {
  s.initialTier = 'media'
  s.R = s.resolve()
  s.tickAuto = createAutoTicker({
    enabled: () => s.R.auto,
    getState: () => s.autoState,
    setState: (st) => {
      s.autoState = st
    },
    frames: s.frameTimes,
    gpus: s.gpuTimes,
    onTier: (tier) => {
      s.autoTier = tier
      s.applyState()
    },
  })
  s.startLoop = () => startLoop(s)
  s.stopLoop = () => stopLoop(s)
  s.stats = () => stats(s)
  s.makeSurface = (cap) => makeSurface(s, cap)
  s.applyState = () => applyState(s)
  s.applyRenderConfig = () => applyRenderConfig(s)
}
