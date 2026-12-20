// Map camera moves of the scene controller: the pull-back from a body (scroll-out, Map button), the
// move-in to a body (map click, deep zoom) and the view the map settles on. Math is in ../map-fly.
import { clamp, focusDisc, sceneDefaultOrbit } from '../camera'
import { MAP_PITCH_MIN, clampMapCamera, overviewCamera, type MapCamera } from '../map'
import {
  flyCameraAt,
  flyCloseOrientation,
  flyDuration,
  flyFocusWeight,
  mapBodyView,
  mapFramingCamera,
  type FlyPlan,
  type ScreenDisc,
} from '../map-fly'
import type { BodyId } from './contract'
import { SCENE_OF } from './body-scene'
import type { MapRenderState } from '../renderer'
import type { AdapterState } from './adapter-state'
import { canvasBox, cloneCam, noteMapChange } from './adapter-map-util'

/** The move-in is a little shorter than the pull-back, and ends still moving into the crossfade. */
const IN_SCALE = 0.85
const IN_END_SPEED = 0.9
/** Pull-back speed when it does not come from a scroll (button, key): starts from rest. */
const REST_SPEED = 0
/**
 * The pull-back holds the close view this long before it moves: the focus scene is fading out under
 * it, and while both show the body from the same place the hand-off reads as one body, not two.
 */
const PULL_HOLD_S = 0.15
// A body without a framed disc (the FTL tunnel stands in for Salto) is met at this fraction of the short side.
const NO_DISC_FRAC = 0.2

/** The camera the map holds after a pull-back: around the last body, or the overview at first load. */
export function mapHomeCamera(s: AdapterState, overview: MapCamera): MapCamera {
  return s.mapHome ? mapBodyView(s.mapHome, overview) : overview
}

function canvasSize(s: AdapterState) {
  const box = canvasBox(s)
  return { w: Math.max(box?.w || s.cssW || 1, 1), h: Math.max(box?.h || s.cssH || 1, 1) }
}

function closeCamera(far: MapCamera, id: BodyId, disc: ScreenDisc, w: number, h: number) {
  const o = flyCloseOrientation(far.yaw, far.pitch)
  return mapFramingCamera(o.yaw, Math.max(o.pitch, MAP_PITCH_MIN), id, disc, w, h)
}

function sceneDisc(id: BodyId, w: number, h: number): ScreenDisc {
  return (
    focusDisc(SCENE_OF[id], w, h) ?? { x: w * 0.5, y: h * 0.5, r: NO_DISC_FRAC * Math.min(w, h) }
  )
}

/**
 * Pull back from `id` to the map. `disc` is where the focus scene drew the body just before the
 * switch (canvas px): the first map frame is built to match it, so the view does not jump.
 */
export function startMapFly(s: AdapterState, id: BodyId, disc: ScreenDisc | null) {
  const { w, h } = canvasSize(s)
  const overview = overviewCamera(w, h)
  s.mapCamW = w
  s.mapCamH = h
  s.mapCamMoved = false
  s.mapVelYaw = 0
  s.mapVelPitch = 0
  s.mapCache = null
  s.mapHome = s.visited ? id : null
  const home = mapHomeCamera(s, overview)
  const v0 = s.mapFlyV0
  s.mapFlyV0 = 0
  if (s.R.motion === 'reduced' || !s.visited) {
    s.mapCam = cloneCam(home)
    s.mapFly = null
    return
  }
  const from = closeCamera(home, id, disc ?? sceneDisc(id, w, h), w, h)
  const plan: FlyPlan = { from, to: home, dur: flyDuration(from, home), v0: v0 || REST_SPEED }
  s.mapCam = cloneCam(from)
  // The body keeps the pose the focus scene had it in (the scene fades out meanwhile).
  const scene = SCENE_OF[id]
  const pose = s.camFade && s.camFade.from === scene ? s.camFade.pose : null
  s.mapFocus = { id, pose: pose ?? sceneDefaultOrbit(scene, s.simTime), dist: from.dist }
  s.mapFly = { plan, t0: performance.now() + PULL_HOLD_S * 1000, reverse: false }
}

/**
 * Move the map camera in on `id`, ending where its scene frames it (the inverse of the pull-back).
 * Returns the move's length in seconds, or null when it cannot be drawn (no canvas, reduced motion).
 */
export function startMapMoveIn(s: AdapterState, id: BodyId): number | null {
  if (s.R.motion === 'reduced' || !s.canvas) return null
  const { w, h } = canvasSize(s)
  const overview = overviewCamera(w, h)
  const far = clampMapCamera(s.mapCam, overview.dist)
  const near = closeCamera(far, id, sceneDisc(id, w, h), w, h)
  const dur = flyDuration(near, far) * IN_SCALE
  // The plan runs body -> far view and is played backwards: it leaves the body at IN_END_SPEED, so
  // the camera is still moving in when the crossfade takes over, and starts from rest.
  s.mapVelYaw = 0
  s.mapVelPitch = 0
  s.mapCam = cloneCam(far)
  // The scene it hands over to drifts on its own clock: the tile follows it live.
  s.mapFocus = { id, pose: null, dist: near.dist }
  s.mapFly = {
    plan: { from: near, to: far, dur, v0: IN_END_SPEED },
    t0: performance.now(),
    reverse: true,
  }
  return dur
}

export function flyProgress(s: AdapterState): number {
  if (!s.mapFly) return 1
  return clamp((performance.now() - s.mapFly.t0) / (s.mapFly.plan.dur * 1000), 0, 1)
}

/** Advance a running fly one frame; at its end the camera lands exactly on the plan's end. */
export function stepMapFly(s: AdapterState) {
  const fly = s.mapFly
  if (!fly) return
  const u = flyProgress(s)
  const at = fly.reverse ? 1 - u : u
  s.mapCam = flyCameraAt(fly.plan, at)
  if (u >= 1) {
    s.mapCam = cloneCam(fly.reverse ? fly.plan.from : fly.plan.to)
    s.mapFly = null
    if (!fly.reverse) s.mapCamMoved = false
  }
  noteMapChange(s)
}

/**
 * The focus-look of the body of a move for the renderer, or undefined when the map is not near it.
 * Cleared once the camera is clear of it and no move is running.
 */
export function mapFocusFor(s: AdapterState, camDist: number): MapRenderState['focus'] {
  const f = s.mapFocus
  if (!f) return undefined
  const w = flyFocusWeight(camDist / f.dist)
  if (w <= 0) {
    if (!s.mapFly && s.trip?.kind !== 'fly') s.mapFocus = null
    return undefined
  }
  const pose = f.pose ?? sceneDefaultOrbit(SCENE_OF[f.id], s.simTime)
  return { id: f.id, az: pose.az, el: pose.el, w }
}
