// Camera moves of the scene controller. The body view is the map camera parked next to the body
// (../map-park), so every move is one camera through one world: the pull-back from a body (scroll-out,
// Map button, Esc), the move-in to one (map click, deep zoom, list pick) and the body-to-body move
// through a bridge view. Math is in ../map-fly and ../map-park.
import { clamp } from '../camera'
import { clampMapCamera, overviewCamera, type MapCamera } from '../map'
import { flyCameraAt, flyDuration, mapBodyView, type FlyPlan } from '../map-fly'
import { mapBridgeCamera, parkCamera, parkCameraDefault, parkYawDefault } from '../map-park'
import type { BodyId } from './contract'
import type { AdapterState } from './adapter-state'
import type { FlyLeg } from './adapter-types'
import { canvasBox, cloneCam, noteMapChange } from './adapter-map-util'

/** The camera the map holds after a pull-back: around the last body, or the overview at first load. */
export function mapHomeCamera(s: AdapterState, overview: MapCamera): MapCamera {
  return s.mapHome ? mapBodyView(s.mapHome, overview) : overview
}

function canvasSize(s: AdapterState) {
  const box = canvasBox(s)
  return { w: Math.max(box?.w || s.cssW || 1, 1), h: Math.max(box?.h || s.cssH || 1, 1) }
}

function parkYawOf(s: AdapterState, w: number, h: number) {
  return s.parkYaw ?? parkYawDefault(w, h)
}

/** The body view's camera as the loop draws it now: orbit input, idle drift, approach and panel included. */
export function parkedCamera(s: AdapterState, id: BodyId, now: number): MapCamera {
  const { w, h } = canvasSize(s)
  return parkCamera(
    id,
    s.orbitApi.parkPoseOf(id, now),
    w,
    h,
    s.orbitApi.insetAt(now),
    parkYawOf(s, w, h),
  )
}

/** Where a move ends: the body view at its default framing `at` sim seconds from now, panel closed. */
function parkedEnd(s: AdapterState, id: BodyId, at: number): MapCamera {
  const { w, h } = canvasSize(s)
  return parkCameraDefault(id, at, w, h, {}, parkYawOf(s, w, h))
}

function startLegs(s: AdapterState, legs: FlyLeg[]) {
  s.mapFly = { legs, leg: 0, t0: performance.now() }
  s.mapCam = cloneCam(legs[0]!.plan.from)
}

/**
 * Pull back from `id` to the map. `from` is the body view's camera exactly as it was drawn this frame:
 * the move starts there at once (no hold, no fade), at the speed of the scroll that asked for it.
 */
export function startMapFly(s: AdapterState, id: BodyId, from: MapCamera | null) {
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
  if (s.R.motion === 'reduced' || !s.visited || !from) {
    s.mapCam = cloneCam(home)
    s.mapFly = null
    return
  }
  const plan: FlyPlan = { from, to: home, dur: flyDuration(from, home), v0 }
  startLegs(s, [{ plan, focus: id }])
}

/**
 * Move the camera to the body view of `id`: from the map camera, or from the body view it is in
 * through the bridge. Returns the move's length in seconds, or null when it cannot be drawn (no
 * canvas, reduced motion).
 */
export function startFlyTo(s: AdapterState, id: BodyId): number | null {
  if (s.R.motion === 'reduced' || !s.canvas) return null
  const { w, h } = canvasSize(s)
  const overview = overviewCamera(w, h)
  const now = performance.now()
  s.mapVelYaw = 0
  s.mapVelPitch = 0
  // The Sun and the probe are seen from the yaw the move arrives with.
  const leaving = s.cameraMode === 'focus' && !s.trip ? s.body : null
  const from = leaving ? parkedCamera(s, leaving, now) : clampMapCamera(s.mapCam, overview.dist)
  const bridge = leaving ? mapBridgeCamera(leaving, id, overview) : null
  s.parkYaw = (bridge ?? from).yaw
  // Durations do not depend on the drift: build the legs once to time them, then aim at where the
  // body's idle drift will be when the camera gets there.
  const probe = parkedEnd(s, id, s.simTime)
  const durs = bridge
    ? [flyDuration(from, bridge), flyDuration(bridge, probe)]
    : [flyDuration(from, probe)]
  const total = durs.reduce((a, b) => a + b, 0)
  const to = parkedEnd(s, id, s.simTime + total)
  const legs: FlyLeg[] = bridge
    ? [
        { plan: { from, to: bridge, dur: durs[0]!, v0: 0 }, focus: leaving! },
        { plan: { from: bridge, to, dur: durs[1]!, v0: 0 }, focus: id },
      ]
    : [{ plan: { from, to, dur: durs[0]!, v0: 0 }, focus: id }]
  startLegs(s, legs)
  return total
}

function legU(s: AdapterState): number {
  const fly = s.mapFly
  if (!fly) return 1
  const dur = fly.legs[fly.leg]!.plan.dur
  return clamp((performance.now() - fly.t0) / (dur * 1000), 0, 1)
}

/** Progress of the running leg, 0..1 (1 when nothing flies). */
export function flyProgress(s: AdapterState): number {
  return legU(s)
}

/** Advance a running move one frame; each leg lands exactly on its plan's end. */
export function stepMapFly(s: AdapterState) {
  const fly = s.mapFly
  if (!fly) return
  const leg = fly.legs[fly.leg]!
  const u = legU(s)
  s.mapCam = flyCameraAt(leg.plan, u)
  if (u >= 1) {
    s.mapCam = cloneCam(leg.plan.to)
    if (fly.leg + 1 < fly.legs.length) {
      fly.t0 += leg.plan.dur * 1000
      fly.leg += 1
    } else {
      s.mapFly = null
      s.mapCamMoved = false
    }
  }
  noteMapChange(s)
}
