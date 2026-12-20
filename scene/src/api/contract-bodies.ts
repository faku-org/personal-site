// Bodies, camera/travel enums and screen-space shapes of the scene contract.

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
  // Stops on the system map, in route order.
  'sol',
  'tierra',
  'luna',
  'marte',
  'jupiter',
  'saturno',
  'neptuno',
  // Off-map stops: deep space (the FTL tunnel) and the pulsar.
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

/**
 * How a trip is drawn. `ftl` = warp bubble; `fly` = the map camera moves in on the body, then a short
 * crossfade into its scene; `fade` = crossfade (skip-travel or reduced motion); `cut` = poster swap.
 */
export type TravelMode = 'ftl' | 'fly' | 'fade' | 'cut'

export interface TravelOptions {
  /**
   * Ask for a drawing mode. Without it a trip from the map is a `fly`, an arrival is `ftl` and any
   * other trip is a `fade`: the warp bubble only plays when the caller (the navigation menu) asks.
   * Falls back to `fade` when the mode cannot be drawn (`fly` off the map, reduced motion).
   */
  mode?: TravelMode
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
