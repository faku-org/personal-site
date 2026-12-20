// SceneController surface: storage, settings view and the controller methods themselves.
import type { DeepPartial } from '../settings/store'
import type { Settings, SystemPrefs } from '../settings/schema'
import type { Resolved } from '../settings/apply'
import type { BodyId, CameraMode, ScreenCircle, TravelOptions, ViewInset } from './contract-bodies'
import type { SceneCapabilities, SceneListener, ScenePhase, SceneStats } from './contract-events'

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
