// Shared state of the scene controller: settings store, GPU handles, trip/orbit/camera state and
// the API groups wired around it (map, orbit, trip, render, geometry, controller).
import type { FrameLoopHandle, Gpu, Surface, Timer } from 'vgpu'
import type { MapCamera, MapLayout, MapPrincipal, ProjectedMap } from '../map'
import type { FlyPlan } from '../map-fly'
import type { Renderer, SceneId, SkyImage } from '../renderer'
import { resolveSettings, type Resolved } from '../settings/apply'
import type { AutoState } from '../settings/auto'
import { createAutoTicker } from '../settings/auto-tick'
import { TIER_TABLE, type Tier } from '../settings/schema'
import { createSettingsStore, type SettingsStore } from '../settings/store'
import { createSky } from '../sky'
import { decodeTexture } from './textures'
import { SKY_URLS } from './assets'
import { SCENE_OF } from './body-scene'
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
  SceneStorage,
  TravelOptions,
  ViewInset,
} from './contract'
import type { MapApi } from './adapter-map'
import type { OrbitApi } from './adapter-orbit'
import type { TripApi } from './adapter-trip'
import type { RenderApi } from './adapter-render'
import type { GeometryApi } from './adapter-geometry'

export interface Approach {
  kind: 'orbit' | 'sun'
  scene: SceneId
  t0: number
  durationMs: number
  guard?: number
}

export interface OrbitInput {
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

export interface Trip {
  kind: 'fade' | 'ftl' | 'fly'
  t0: number
  from: SceneId
  to: SceneId
  toBody: BodyId
  total: number // seconds
  arrival: boolean
  adapted: boolean
  skipped: boolean
  done: Array<() => void>
  /** FTL trips: the camera the map frame holds while it crossfades into the warp bubble. */
  fromMap: { cam: MapCamera; focus: BodyId | null } | null
}

/** One leg of a camera move: the plan and the body whose view it leaves or enters. */
export interface FlyLeg {
  plan: FlyPlan
  focus: BodyId
}

/**
 * A camera move on the map: the pull-back from a body, the move-in to one (one leg), or a body-to-body
 * move through the bridge (two legs).
 */
export interface MapFly {
  legs: FlyLeg[]
  /** Index of the running leg and when it started (ms). */
  leg: number
  t0: number
}

export interface MapCache {
  w: number
  h: number
  /** Camera snapshot the cache was built with. */
  cam: MapCamera
  /** Default overview camera for this canvas size. */
  overview: MapCamera
  /** Principal point and focus weight the projection was built with. */
  pc: MapPrincipal
  focusId: BodyId | null
  focusW: number
  /** Projected 3D view of the world. */
  projected: ProjectedMap
  /** Projected layout: screen-space body circles for labels and hit-testing. */
  layout: MapLayout
  /** Packed projected bodies buffer for map.wgsl. */
  data: Float32Array<ArrayBuffer>
}

export interface AdapterState {
  hasGpu: boolean
  store: SettingsStore
  listeners: Set<SceneListener>
  emit: (e: SceneEvent) => void
  unsubscribeStore: () => void
  canvas: HTMLCanvasElement | undefined
  initPromise: Promise<void> | undefined
  gpu: Gpu | undefined
  surface: Surface | undefined
  surfaceDprCap: number
  renderer: Renderer | undefined
  ready: boolean
  failed: { reason: FallbackReason; message?: string } | undefined
  disposed: boolean
  paused: boolean
  gpuTimer: Timer | undefined
  loop: FrameLoopHandle | undefined
  pendingConfig: Resolved['render'] | undefined
  pendingResize: boolean
  initialTier: Tier
  autoTier: Tier
  autoState: AutoState | undefined
  R: Resolved
  sky: ReturnType<typeof createSky>
  body: BodyId
  scene: SceneId
  trip: Trip | undefined
  queued: { body: BodyId; opts?: TravelOptions; done: Array<() => void> } | undefined
  pendingArrival: { body: BodyId; opts?: TravelOptions; done: Array<() => void> } | undefined
  phase: ScenePhase
  cameraMode: CameraMode
  inset: Required<ViewInset>
  insetCur: Required<ViewInset>
  insetFrom: Required<ViewInset>
  insetT0: number
  insetAnim: boolean
  cssW: number
  cssH: number
  approach: Approach | undefined
  orbitInput: OrbitInput
  pointers: Map<number, { x: number; y: number }>
  dragLast: { x: number; y: number; t: number } | null
  pinchPrev: number
  dragged: boolean
  suppressPickUntil: number
  idleCutTimer: number | undefined
  simTime: number
  scroll: number
  lastNow: number
  adaptEV: number
  fadeTimer: number | undefined
  frameTimes: number[]
  gpuTimes: number[]
  mapCache: MapCache | null
  mapHighlight: BodyId | null
  mapMoon: number
  mapCam: MapCamera
  mapCamMoved: boolean
  mapCamW: number
  mapCamH: number
  mapFly: MapFly | null
  mapVelYaw: number
  mapVelPitch: number
  mapDrag: {
    id: number
    x: number
    y: number
    t: number
    moved: number
    mode: 'rotate' | 'pan'
  } | null
  texLoaded: Set<string>
  texTasks: Map<string, Promise<void>>
  texChain: Promise<void>
  ensureTextures: (id: SceneId) => Promise<void>
  overZoom: number
  overZoomT: number
  /** When the current scroll-out burst started (ms), and the log speed it had (1/s) for the pull-back. */
  overZoomT0: number
  mapFlyV0: number
  /** A body has been framed since load: the map opens around the last one, not on the overview. */
  visited: boolean
  /** The body the map camera is centred on after a pull-back (null = the fitted overview). */
  mapHome: BodyId | null
  /** Yaw the Sun, the pulsar and the probe are seen from in their body view (null = the overview's). */
  parkYaw: number | null
  /** When a deep zoom last asked to enter a body (ms). */
  mapEnterAt: number
  tickAuto: (now: number) => void
  mapApi: MapApi
  orbitApi: OrbitApi
  tripApi: TripApi
  renderApi: RenderApi
  geometryApi: GeometryApi
  controller: SceneController
}

function safeStorage(): SceneStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function framed(s: AdapterState): SceneId {
  return s.cameraMode === 'map' ? 'map' : s.scene
}

export function capabilities(s: AdapterState): SceneCapabilities {
  return {
    live: s.ready && s.R.sceneEnabled,
    map: true,
    freeCamera: true,
    picking: s.cameraMode === 'map' ? 'ray' : 'focused',
    exactScreenCircles:
      typeof (s.renderer as (Renderer & { getBodyScreen?: unknown }) | undefined)?.getBodyScreen ===
      'function',
  }
}

function createStoreFor(opts: SceneControllerOptions, hasGpu: boolean): SettingsStore {
  return createSettingsStore({
    storage: opts.storage === undefined ? safeStorage() : opts.storage,
    reducedMotionQuery:
      typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null,
    webgpu: hasGpu,
  })
}

function emitTo(listeners: Set<SceneListener>) {
  return (e: SceneEvent) => {
    for (const l of [...listeners]) l(e)
  }
}

function initialOrbitInput(): OrbitInput {
  return {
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
}

function createState(
  opts: SceneControllerOptions,
  hasGpu: boolean,
  store: SettingsStore,
  listeners: Set<SceneListener>,
): AdapterState {
  const body: BodyId = opts.initialBody ?? 'sol'
  return {
    hasGpu,
    store,
    listeners,
    emit: emitTo(listeners),
    unsubscribeStore: () => {},
    canvas: undefined,
    initPromise: undefined,
    gpu: undefined,
    surface: undefined,
    surfaceDprCap: 2,
    renderer: undefined,
    ready: false,
    failed: undefined,
    disposed: false,
    paused: false,
    gpuTimer: undefined,
    loop: undefined,
    pendingConfig: undefined,
    pendingResize: false,
    initialTier: 'media' as Tier,
    autoTier: 'media' as Tier,
    autoState: undefined,
    R: undefined,
    body,
    scene: SCENE_OF[body],
    trip: undefined,
    queued: undefined,
    pendingArrival: undefined,
    phase: 'booting' as ScenePhase,
    cameraMode: 'focus' as CameraMode,
    inset: { left: 0, right: 0, bottom: 0 },
    insetCur: { left: 0, right: 0, bottom: 0 },
    insetFrom: { left: 0, right: 0, bottom: 0 },
    insetT0: 0,
    insetAnim: false,
    cssW: 1,
    cssH: 1,
    approach: undefined,
    orbitInput: initialOrbitInput(),
    pointers: new Map<number, { x: number; y: number }>(),
    dragLast: null,
    pinchPrev: 0,
    dragged: false,
    suppressPickUntil: 0,
    idleCutTimer: undefined,
    simTime: 0,
    scroll: 0,
    lastNow: 0,
    adaptEV: 0,
    fadeTimer: undefined,
    frameTimes: [],
    gpuTimes: [],
    mapCache: null,
    mapHighlight: null,
    mapMoon: 0,
    mapCam: { yaw: 0, pitch: (24 * Math.PI) / 180, dist: 100, target: [0, 0, 0] },
    mapCamMoved: false,
    mapCamW: 0,
    mapCamH: 0,
    mapFly: null,
    mapVelYaw: 0,
    mapVelPitch: 0,
    mapDrag: null,
    texLoaded: new Set<string>(),
    texTasks: new Map<string, Promise<void>>(),
    texChain: Promise.resolve(),
    ensureTextures: () => Promise.resolve(),
    overZoom: 0,
    overZoomT: 0,
    overZoomT0: 0,
    mapFlyV0: 0,
    visited: false,
    mapHome: null,
    mapEnterAt: -1e9,
    parkYaw: null,
  } as unknown as AdapterState
}

function createSkyFor(state: AdapterState) {
  return createSky({
    tier: () => TIER_TABLE[state.R.tier].skyMap,
    enabled: () => !!state.renderer && state.R.sceneEnabled && !state.disposed,
    apply: (im) => state.renderer?.setSkyImage(im),
    reduced: () => state.R.motion === 'reduced',
    renderStill: () => state.tripApi.renderStillOnce(),
    decode: async (url): Promise<SkyImage | null> => {
      const im = await decodeTexture({ kind: 'rgba', url })
      if (state.disposed || im.kind !== 'rgba') return null
      return { width: im.width, height: im.height, rgba: im.rgba, mips: im.mips }
    },
    urls: SKY_URLS,
    onFirstFrame: () => state.emit({ type: 'loaded', what: 'frame' }),
    logLabel: '[scene] sky map',
  })
}

function createTickerFor(state: AdapterState) {
  return createAutoTicker({
    enabled: () => state.R.auto,
    getState: () => state.autoState,
    setState: (st) => {
      state.autoState = st
    },
    frames: state.frameTimes,
    gpus: state.gpuTimes,
    onTier: (tier) => {
      state.autoTier = tier
      state.renderApi.applyState()
    },
  })
}

export function createAdapterState(opts: SceneControllerOptions): AdapterState {
  const hasGpu = typeof navigator !== 'undefined' && 'gpu' in navigator
  const store = createStoreFor(opts, hasGpu)
  const listeners = new Set<SceneListener>()
  const state = createState(opts, hasGpu, store, listeners)
  state.R = resolve(state)
  state.sky = createSkyFor(state)
  state.tickAuto = createTickerFor(state)
  return state
}

function resolve(s: AdapterState): Resolved {
  return resolveSettings(s.store.get(), s.store.getSystem(), s.autoTier)
}
