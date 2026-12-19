// The boundary between the site (React) and the WebGPU scene.
//
// Types and plain constants only: no DOM, no vgpu, no renderer. The host type-checks against this file (through
// `public.d.ts`) and never sees the renderer, so the renderer and its WGSL can change freely as long
// as this contract holds. `index.ts` is the runtime entry; `adapter.ts` implements the contract over
// the current one-body-per-frame renderer. Everything marked STUB is accepted by the contract but
// only approximated until the renderer supports it (see docs/scene-architecture.md).

import type { Resolved } from '../settings/apply'
import type { DeepPartial } from '../settings/store'
import type { Settings, SystemPrefs } from '../settings/schema'

/** A place the camera can be. Stops on the site map 1:1 onto bodies; `salto` is deep space (the FTL tunnel). */
export type BodyId =
  | 'sol'
  | 'tierra'
  | 'luna'
  | 'marte'
  | 'jupiter'
  | 'saturno'
  | 'neptuno'
  | 'salto'
  | 'pulsar'

export const BODY_IDS: readonly BodyId[] = [
  'sol',
  'tierra',
  'luna',
  'marte',
  'jupiter',
  'saturno',
  'neptuno',
  'salto',
  'pulsar',
]

/**
 * - `map`: the whole system on one screen (scene/src/map.ts layout), every body visible and pickable.
 * - `focus`: framed on the current body (what the renderer does today).
 * - `orbit`: free orbit around the current body (pointer drag, touch, wheel/pinch zoom). Every body scene
 *   supports it; the camera eases back into the slow idle drift after ~6 s without input (no inertia or
 *   idle-return animation under reduced motion).
 */
export type CameraMode = 'map' | 'focus' | 'orbit'

/** How a trip is drawn. `ftl` = warp bubble; `fade` = crossfade (skip-travel or reduced motion); `cut` = poster swap. */
export type TravelMode = 'ftl' | 'fade' | 'cut'

export interface TravelOptions {
  /** Total trip length in ms for `ftl` trips (default 6500, minimum 2500). */
  durationMs?: number
  /** Ignore the trip and arrive now (same as `setBody`). */
  instant?: boolean
}

/** A circle in CSS pixels, in client (viewport) coordinates: the same space as `pick` and `position: fixed`. */
export interface ScreenCircle {
  x: number
  y: number
  r: number
}

/**
 * Space the host's UI takes over the canvas (CSS px). The canvas keeps covering the full viewport; the
 * camera moves its principal point (off-axis projection) so the focused body is centred in the free area
 * (viewport minus these insets) and scales the framing so the body — including the Sun's corona margin and
 * Saturn's rings — fits inside it with margin. Changes animate over 240 ms cubic-bezier(0.2,0,0,1) (cut
 * under reduced motion).
 */
export interface ViewInset {
  left?: number
  right?: number
  bottom?: number
}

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

export type SceneListener = (event: SceneEvent) => void

/** Storage the settings are persisted to. The host injects it (autosave with a visible state). */
export interface SceneStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** The settings store the host binds its panel to (the scene's own store, framework-free). */
export interface SceneSettings {
  get(): Settings
  getSystem(): SystemPrefs
  update(patch: DeepPartial<Settings>): void
  reset(): void
  subscribe(listener: (settings: Settings, system: SystemPrefs) => void): () => void
}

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

export interface SceneControllerOptions {
  /** Where settings live. Default: `localStorage` (or memory when blocked). */
  storage?: SceneStorage | null
  /** Body shown before the first trip. Default `sol`. */
  initialBody?: BodyId
}

export interface SceneController {
  /** Attach to a canvas and start WebGPU. Idempotent for the same canvas. Never rejects: failures emit `fallback`. */
  init(canvas: HTMLCanvasElement): Promise<void>
  readonly body: BodyId
  readonly phase: ScenePhase
  readonly capabilities: SceneCapabilities
  readonly settings: SceneSettings
  resolved(): Resolved

  /** Show a body now, without a trip (crossfade when live). */
  setBody(body: BodyId): void
  /** Travel to a body. Resolves on arrival (or immediately when already there). A new trip waits for the current one. */
  travelTo(body: BodyId, opts?: TravelOptions): Promise<void>
  /** First load: start inside the FTL bubble and exit into the system at `body`. */
  arrive(body: BodyId, opts?: TravelOptions): Promise<void>
  /** End the current trip now (the exit still plays, short). During an arrival approach, jumps to the final view. */
  skipTravel(): void

  setCameraMode(mode: CameraMode): void
  readonly cameraMode: CameraMode
  /** Zoom the orbit camera by `factor` (< 1 closer, > 1 farther), clamped to the body's close limit. */
  zoomBy(factor: number): void
  /**
   * Keep the focused body centred in the part of the canvas the UI leaves free, via a principal-point
   * (off-axis) camera offset. The canvas stays full-viewport; framing scales to fit the free area.
   */
  setViewInset(inset: ViewInset): void

  /** Pick at client coordinates. Emits `pick` and returns the body (or null). */
  pick(clientX: number, clientY: number): BodyId | null
  /** Map mode: the body under client coordinates (same reach as `pick`), without emitting. Null elsewhere. */
  hitTest(clientX: number, clientY: number): BodyId | null
  /** Map mode: draw the hover ring on a body (pointer over it, or its route stop hovered / focused). */
  setHighlight(body: BodyId | null): void
  /** Where a body is on screen, in client CSS pixels; null when it is not in view. */
  bodyScreenCircle(body: BodyId): ScreenCircle | null
  /**
   * The framed body on screen now, in client CSS pixels. Cheap: meant to be read every animation frame
   * (the halo follows it). From the renderer's projection when it reports one
   * (`capabilities.exactScreenCircles`), otherwise the per-body estimate. Null while the FTL/fade
   * transit runs and without the live scene; valid every frame during an arrival approach and while
   * orbiting or the view inset animates. For Saturn `r` is the planet alone, without its rings.
   */
  bodyScreen(): ScreenCircle | null
  /** Baked still for a body (fallback and first paint). */
  posterUrl(body: BodyId): string

  /** Stop rendering (route without the scene, hidden tab). The canvas keeps its last frame. */
  pause(): void
  resume(): void
  stats(): SceneStats
  on(listener: SceneListener): () => void
  dispose(): void
}

export type { Resolved, Settings, SystemPrefs, DeepPartial }
