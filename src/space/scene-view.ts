import { useSyncExternalStore } from 'react'
import type {
  BodyId,
  CameraMode,
  FallbackReason,
  SceneController,
  TravelMode,
} from '@site/scene/api'

export interface Trip {
  from: BodyId
  to: BodyId
  mode: TravelMode
  durationMs: number
  arrival: boolean
  startedAt: number
}

export interface SceneLoading {
  step: 'engine' | 'shaders' | 'first-frame' | 'system'
  progress: number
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
  /** Boot progress while the first frame is not on screen yet; null once it is painted. */
  loading: SceneLoading | null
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
  loading: null,
}
const viewListeners = new Set<() => void>()

function setView(next: Partial<SceneView>) {
  view = { ...view, ...next }
  for (const listener of [...viewListeners]) listener()
}

export function trackView(scene: SceneController) {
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
      case 'loading':
        // System texture loads on demand after boot do not reopen the boot cover state.
        if (!(view.painted && e.step === 'system')) {
          setView({ loading: { step: e.step, progress: e.progress } })
        }
        break
      case 'loaded':
        if (e.what === 'frame') setView({ painted: true, loading: null })
        else setView({ textures: true })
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
