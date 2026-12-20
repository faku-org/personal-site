// Arrival approach splines: Catmull-Rom paths in the final camera frame.
import { clamp, type OrbitPose, type V3 } from './camera-types'
import { orbitCamera } from './camera-orbit'

// Control points are spherical coordinates around the body in the final camera frame:
// (azimuth around the final view direction, elevation, distance factor in units of the final
// camera distance). Azimuth 0 = final framing side, +90deg = the body's right, 180deg = behind,
// 270deg = left. The final camera sits at (0, 0, 1.0) in these coordinates.
//
// A short, calm approach: the camera closes in from one side (about 32 deg of azimuth at most),
// drops slightly and settles into the final framing. No swing around the body: spinning around a
// planet on arrival reads as dizziness.
const ORBIT_PATH: V3[] = [
  [-0.55, 0.34, 2.45], // far away, off to the side and a bit above
  [-0.42, 0.25, 2.0],
  [-0.26, 0.15, 1.58],
  [-0.11, 0.06, 1.22],
  [0, 0, 1], // final framing
]

const SUN_PATH: V3[] = [
  [0.18, 1.48, 2.35], // high above the pole, far away
  [0.12, 1.08, 1.78],
  [0.07, 0.62, 1.4],
  [0.03, 0.2, 1.1],
  [0, 0, 1], // final framing
]

function evalSpline(pts: V3[], s: number): V3 {
  const n = pts.length
  const f = clamp(s, 0, 1) * (n - 1)
  const i = Math.min(Math.floor(f), n - 2)
  const t = f - i
  const p1 = pts[i]!
  const p2 = pts[i + 1]!
  const p0 = i > 0 ? pts[i - 1]! : ([2 * p1[0] - p2[0], 2 * p1[1] - p2[1], 2 * p1[2] - p2[2]] as V3)
  const p3 =
    i + 2 < n ? pts[i + 2]! : ([2 * p2[0] - p1[0], 2 * p2[1] - p1[1], 2 * p2[2] - p1[2]] as V3)
  const t2 = t * t
  const t3 = t2 * t
  const out: V3 = [0, 0, 0]
  for (let k = 0; k < 3; k++) {
    const a = p0[k]!
    const b = p1[k]!
    const c = p2[k]!
    const d = p3[k]!
    out[k] =
      0.5 *
      (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
  }
  return out
}

/**
 * Camera pose along an arrival approach: Catmull-Rom through the control points in the final
 * camera's frame, smoothstep time remap (ease-in and ease-out; decelerates into the final view).
 * `u` is 0..1. Always looks at the body centre; never closer than the distance floor.
 */
export function approachPose(kind: 'orbit' | 'sun', finalPose: OrbitPose, u: number): OrbitPose {
  const final = orbitCamera(finalPose)
  const D = finalPose.dist
  const path = kind === 'sun' ? SUN_PATH : ORBIT_PATH
  const s = clamp(u, 0, 1)
  const eased = s * s * (3 - 2 * s)
  const [azR, el, r] = evalSpline(path, eased)
  const er: V3 = [-final.fwd[0], -final.fwd[1], -final.fwd[2]]
  const ce = Math.cos(el)
  const sa = Math.sin(azR)
  const ca = Math.cos(azR)
  const se = Math.sin(el)
  const rr = Math.max(r, 0.35)
  let P: V3 = [
    D * rr * (se * final.up[0] + ce * (sa * final.right[0] + ca * er[0])),
    D * rr * (se * final.up[1] + ce * (sa * final.right[1] + ca * er[1])),
    D * rr * (se * final.up[2] + ce * (sa * final.right[2] + ca * er[2])),
  ]
  const len = Math.hypot(P[0], P[1], P[2]) || 1
  const MIN_DIST = 1.6 // well above the 1.4-radii floor
  if (len < MIN_DIST)
    P = [(P[0] / len) * MIN_DIST, (P[1] / len) * MIN_DIST, (P[2] / len) * MIN_DIST]
  const dist = Math.hypot(P[0], P[1], P[2])
  const outEl = Math.asin(clamp(P[1] / dist, -1, 1))
  const outAz = Math.atan2(P[0], P[2])
  return { az: outAz, el: outEl, dist }
}
