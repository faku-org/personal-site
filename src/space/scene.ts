import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type {
  BodyId,
  CameraMode,
  FallbackReason,
  Resolved,
  SceneController,
  SceneEvent,
  Settings,
  TravelMode,
} from '@site/scene/api'
import { browserStorage, createAutosaveStorage, type SaveStatus } from './autosave'

// One scene per page, kept across route changes (WebGPU device, textures and the settings store
// survive navigating to the blog and back). The scene module is a separate chunk: the page's first
// paint and its prerendered HTML never wait for it.

export const autosave = createAutosaveStorage(
  typeof window === 'undefined' ? null : browserStorage(),
)

let controller: SceneController | null = null
let loading: Promise<SceneController> | null = null
const waiting = new Set<() => void>()

export function loadScene(): Promise<SceneController> {
  loading ??= import('@site/scene/api').then((m) => {
    controller = m.createSceneController({ storage: autosave })
    trackView(controller)
    // Test hook for the screenshot scripts (dev server only).
    if (import.meta.env.DEV) Object.assign(window, { __scene: controller })
    for (const w of [...waiting]) w()
    return controller
  })
  return loading
}

export const getScene = () => controller

/** The controller once its chunk is loaded (null before). */
export function useScene(): SceneController | null {
  return useSyncExternalStore(
    (cb) => {
      waiting.add(cb)
      return () => void waiting.delete(cb)
    },
    () => controller,
    () => null,
  )
}

export function useSceneEvents(listener: (e: SceneEvent) => void) {
  const scene = useScene()
  useEffect(() => {
    if (!scene) return undefined
    const off = scene.on(listener)
    return () => off()
  }, [scene, listener])
}

const EMPTY_SUB = () => () => {}

export function useSettings(): Settings | null {
  const scene = useScene()
  const subscribe = useCallback(
    (cb: () => void) => (scene ? scene.settings.subscribe(cb) : EMPTY_SUB()),
    [scene],
  )
  return useSyncExternalStore(
    subscribe,
    () => scene?.settings.get() ?? null,
    () => null,
  )
}

export function useResolved(): Resolved | null {
  const scene = useScene()
  const subscribe = useCallback(
    (cb: () => void) =>
      scene
        ? scene.on((e) => {
            if (e.type === 'resolved') cb()
          })
        : EMPTY_SUB(),
    [scene],
  )
  return useSyncExternalStore(
    subscribe,
    () => scene?.resolved() ?? null,
    () => null,
  )
}

export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(autosave.subscribe, autosave.status, autosave.status)
}

export interface Trip {
  from: BodyId
  to: BodyId
  mode: TravelMode
  durationMs: number
  arrival: boolean
  startedAt: number
}

export interface SceneView {
  /** Where the camera is (the destination while travelling). */
  body: BodyId
  trip: Trip | null
  /** The arrival approach path (fly-around / Sun drop) is playing. */
  approach: boolean
  camera: CameraMode
  live: boolean
  fallback: FallbackReason | null
  /** The first live frame is on screen (the canvas is no longer blank). Stays true. */
  painted: boolean
  /** The maps the system map shows are loaded (planets no longer placeholders). Stays true. */
  textures: boolean
}

// One view store per page, fed by the controller's events from the moment it exists, so every
// component (stage, shell) reads the same state without its own subscription.
let view: SceneView = {
  body: 'sol',
  trip: null,
  approach: false,
  camera: 'focus',
  live: false,
  fallback: null,
  painted: false,
  textures: false,
}
const viewListeners = new Set<() => void>()

function setView(next: Partial<SceneView>) {
  view = { ...view, ...next }
  for (const l of [...viewListeners]) l()
}

function trackView(scene: SceneController) {
  setView({ body: scene.body, camera: scene.cameraMode, live: scene.capabilities.live })
  scene.on((e) => {
    switch (e.type) {
      case 'ready':
        setView({ live: e.capabilities.live, fallback: null })
        break
      case 'fallback':
        setView({ live: false, fallback: e.reason })
        break
      case 'travel-start':
        setView({
          body: e.to,
          trip: {
            from: e.from,
            to: e.to,
            mode: e.mode,
            durationMs: e.durationMs,
            arrival: e.arrival,
            startedAt: performance.now(),
          },
          approach: false,
        })
        break
      case 'travel-end':
        setView({ body: e.at, trip: null })
        break
      case 'approach':
        setView({ approach: e.active })
        break
      case 'camera':
        setView({ camera: e.mode })
        break
      case 'loaded':
        setView(e.what === 'frame' ? { painted: true } : { textures: true })
        break
      default:
        break
    }
  })
}

const subscribeView = (cb: () => void) => {
  viewListeners.add(cb)
  return () => void viewListeners.delete(cb)
}
const getView = () => view

/** The scene state the shell renders from. */
export function useSceneView(): SceneView {
  return useSyncExternalStore(subscribeView, getView, getView)
}
