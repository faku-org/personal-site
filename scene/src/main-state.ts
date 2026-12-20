// State of the standalone debug page (scene/index.html): DOM refs, settings store and the mutable
// scene/render state shared by its helpers.
import type { FrameLoopHandle, Gpu, Surface, Timer } from 'vgpu'
import type { Renderer, RenderState, SceneId } from './renderer'
import { PULSAR_K } from './renderer'
import type { Resolved } from './settings/apply'
import type { AutoState } from './settings/auto'
import { TIER_TABLE, type Tier } from './settings/schema'
import { createSettingsStore, type SettingsStore } from './settings/store'
import type { SettingsPanel } from './ui/settings-panel'
import { createSky } from './sky'
import { SKY_URLS } from './api/assets'

export type Timeline =
  | { kind: 'fade'; t0: number; from: SceneId; to: SceneId }
  | { kind: 'ftl'; t0: number; from: SceneId; to: SceneId }

interface MainStats {
  fps: number
  ms: number
  gpuMs: number
  spans: Record<string, number>
  size: number[]
  dpr: number
  scene: SceneId
  jumping: boolean
  earthReady: boolean
  tier: Tier
  auto: boolean
}

export interface MainState {
  // DOM
  canvas: HTMLCanvasElement
  poster: HTMLImageElement
  statsEl: HTMLOutputElement
  jumpBtn: HTMLButtonElement
  velInput: HTMLInputElement
  sceneBtns: HTMLButtonElement[]
  hud: HTMLElement
  // settings
  store: SettingsStore
  initialTier: Tier
  autoTier: Tier
  autoState: AutoState | undefined
  exposureEv: number
  R: Resolved
  // gpu / renderer
  gpu: Gpu
  surface: Surface
  surfaceDprCap: number
  renderer: Renderer | undefined
  rendererPromise: Promise<void> | undefined
  ready: boolean
  pendingConfig: Resolved['render'] | undefined
  panel: SettingsPanel | undefined
  gpuTimer: Timer | undefined
  loop: FrameLoopHandle | undefined
  // scene timeline / loop
  scene: SceneId
  tl: Timeline | undefined
  manualVel: number
  simTime: number
  scroll: number
  lastNow: number
  adaptEV: number
  earthReady: boolean
  failedMessage: string
  frameTimes: number[]
  gpuTimes: number[]
  lastSpans: Record<string, number>
  pendingResize: boolean
  frozenU: number | undefined
  sunsetOn: boolean
  sunsetOffDeg: number | undefined
  transitOn: boolean
  transitTime: number
  transitCamTime: number
  starK: number
  // helpers wired after creation
  sky: ReturnType<typeof createSky>
  tickAuto: (now: number) => void
  isReduced: () => boolean
  resolve: () => Resolved
  syncButtons: () => void
  syncSky: () => void
  afterFrame: () => void
  adaptTo: (from: SceneId, to: SceneId) => void
  stateAt: (dt: number) => RenderState
  stillState: () => RenderState
  renderStillOnce: () => void
  showPoster: () => void
  changeScene: (to: SceneId) => void
  startJump: () => void
  startLoop: () => void
  stopLoop: () => void
  applyState: () => void
  applyRenderConfig: () => void
  makeSurface: (cap: number) => void
  stats: () => MainStats
}

export const DEBUG = new URLSearchParams(location.search).has('debug')

export const POSTERS = import.meta.glob('../posters/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

export const POSTER_ALT: Record<SceneId, string> = {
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

export async function decodeImage(url: string) {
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

function safeStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T

export function createMainState(): MainState {
  const store = createSettingsStore({
    storage: safeStorage(),
    reducedMotionQuery: window.matchMedia('(prefers-reduced-motion: reduce)'),
    webgpu: 'gpu' in navigator,
  })
  const state = {
    canvas: $<HTMLCanvasElement>('#gpu'),
    poster: $<HTMLImageElement>('#poster'),
    statsEl: $<HTMLOutputElement>('#stats'),
    jumpBtn: $<HTMLButtonElement>('#jump'),
    velInput: $<HTMLInputElement>('#vel'),
    sceneBtns: [...document.querySelectorAll<HTMLButtonElement>('button[data-scene]')],
    hud: $('#hud'),
    store,
    initialTier: 'media' as Tier,
    autoTier: 'media' as Tier,
    autoState: undefined,
    exposureEv: 0,
    R: undefined,
    gpu: undefined,
    surface: undefined,
    surfaceDprCap: 2,
    renderer: undefined,
    rendererPromise: undefined,
    ready: false,
    pendingConfig: undefined,
    panel: undefined,
    gpuTimer: undefined,
    loop: undefined,
    scene: 'sol' as SceneId,
    tl: undefined,
    manualVel: 0,
    simTime: 0,
    scroll: 0,
    lastNow: 0,
    adaptEV: 0,
    earthReady: false,
    failedMessage: '',
    frameTimes: [],
    gpuTimes: [],
    lastSpans: {},
    pendingResize: false,
    frozenU: undefined,
    sunsetOn: false,
    sunsetOffDeg: undefined,
    transitOn: false,
    transitTime: 0,
    transitCamTime: 0,
    starK: PULSAR_K,
  } as unknown as MainState
  state.panel = undefined
  state.sky = createSky({
    tier: () => TIER_TABLE[state.R.tier].skyMap,
    enabled: () => !!state.renderer && state.R.sceneEnabled,
    apply: (im) => state.renderer?.setSkyImage(im),
    reduced: () => state.isReduced(),
    renderStill: () => state.renderStillOnce(),
    decode: async (url) => {
      const im = await decodeImage(url)
      return { width: im.w, height: im.h, rgba: im.data }
    },
    urls: SKY_URLS,
    logLabel: 'sky map',
  })
  state.syncSky = () => state.sky.sync()
  state.afterFrame = () => state.sky.afterFrame()
  return state
}
