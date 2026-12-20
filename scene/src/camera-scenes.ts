// Per-scene camera constants (fov, distances, default Earth pose).
import type { OrbitPose, V3 } from './camera-types'

export const SUN = { fov: 40, dist: 5.0 }
export const PULSAR = { fov: 34, dist: 18 }
export const EARTH = { fov: 34 }
export const PLANET_BODY: Partial<Record<string, number>> = {
  luna: 0,
  marte: 1,
  jupiter: 2,
  saturno: 3,
  neptuno: 4,
}
// Body 0 is Luna, framed a little wider so Earth fits in the lunar sky.
export const PLANET_DIST: Record<number, number> = { 0: 4.8, 1: 4.1, 2: 5.3, 3: 7.2, 4: 4.3 }

const EARTH_POS: V3 = [0, 0.32, 3.75]
const EARTH_DIST = Math.hypot(EARTH_POS[0], EARTH_POS[1], EARTH_POS[2])
const EARTH_EL = Math.asin(EARTH_POS[1] / EARTH_DIST)
export const EARTH_DEFAULT_POSE: OrbitPose = { az: 0, el: EARTH_EL, dist: EARTH_DIST }

export const FIT_MARGIN = 0.9
