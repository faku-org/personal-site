// State shapes of the scene adapter: approach/orbit input, trips and map camera moves.
import type { MapCamera } from '../map'
import type { FlyPlan } from '../map-fly'
import type { SceneId } from '../renderer'
import type { BodyId } from './contract'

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
