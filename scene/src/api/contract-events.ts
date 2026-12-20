// Capabilities, phases, events and stats of the scene contract.
import type { BodyId, CameraMode, ScreenCircle, TravelMode } from './contract-bodies'
import type { Resolved } from '../settings/apply'

export interface SceneCapabilities {
  /** WebGPU is up and the live scene renders. False = posters only. */
  live: boolean
  /** The `map` camera shows every body. False while it is stubbed. */
  map: boolean
  /** The orbit camera takes input (drag rotates, wheel/pinch zooms). */
  freeCamera: boolean
  /** `ray` = per-body ray picking; `focused` = only the body in frame can be picked (approximate circle). */
  picking: 'ray' | 'focused'
  /** `bodyScreen` / `bodyScreenCircle` come from the renderer's camera (true) or a per-body estimate (false). */
  exactScreenCircles: boolean
}

export type ScenePhase = 'booting' | 'idle' | 'traveling'

export type FallbackReason = 'no-webgpu' | 'disabled' | 'error'

export type SceneEvent =
  | { type: 'ready'; capabilities: SceneCapabilities }
  | { type: 'fallback'; reason: FallbackReason; message?: string }
  | {
      type: 'travel-start'
      from: BodyId
      to: BodyId
      mode: TravelMode
      durationMs: number
      /** True for the first-load arrival (FTL exit into the system). */
      arrival: boolean
    }
  | { type: 'travel-end'; at: BodyId; skipped: boolean }
  /** Arrival approach path (fly-around / Sun drop) starts or ends (skipped or finished). */
  | { type: 'approach'; active: boolean }
  | { type: 'pick'; body: BodyId | null; circle: ScreenCircle | null }
  | { type: 'camera'; mode: CameraMode }
  /** Map mode: the world scrolled (the portrait map is taller than the screen). `y` = vertical pan, CSS px, <= 0. */
  | { type: 'map-pan'; y: number }
  | { type: 'resolved'; resolved: Resolved }
  /**
   * Boot progress after `ready`: `frame` = the first frame is on screen (the canvas is no longer
   * blank); `textures` = the maps the system map shows are bound (planets no longer placeholders).
   */
  | { type: 'loaded'; what: 'frame' | 'textures' }
  /** Boot progress with a human-readable step key and 0..1 progress, for slow devices. */
  | {
      type: 'loading'
      step: 'engine' | 'shaders' | 'first-frame' | 'system'
      progress: number
    }

export type SceneListener = (event: SceneEvent) => void

export interface SceneStats {
  fps: number
  gpuMs: number
  size: readonly [number, number]
  dpr: number
  body: BodyId
  phase: ScenePhase
  tier: Resolved['tier']
  auto: boolean
}
