// View inset animation, camera framing and CSS canvas measurement.
import { clamp, computeView, type ViewProjection } from '../camera'
import type { SceneId } from '../renderer'
import type { ViewInset } from './contract'
import type { AdapterState } from './adapter-state'
import { isReduced } from './adapter-orbit-idle'

const INSET_MS = 240
export const MAX_EL = (80 * Math.PI) / 180

function cubicBezierEase(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx
  return (t: number) => {
    const x = clamp(t, 0, 1)
    let u = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(u) - x
      if (Math.abs(err) < 1e-6) break
      const d = sampleDX(u)
      if (Math.abs(d) < 1e-6) break
      u = clamp(u - err / d, 0, 1)
    }
    let lo = 0
    let hi = 1
    if (Math.abs(sampleX(u) - x) > 1e-4) {
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5
        if (sampleX(mid) < x) lo = mid
        else hi = mid
      }
      u = (lo + hi) * 0.5
    }
    return sampleY(u)
  }
}
const insetEase = cubicBezierEase(0.2, 0, 1, 1)

export function measureCss(s: AdapterState) {
  if (!s.canvas) return
  const w = s.canvas.clientWidth
  const h = s.canvas.clientHeight
  if (w > 0) s.cssW = w
  if (h > 0) s.cssH = h
}

export function insetAt(s: AdapterState, now: number): Required<ViewInset> {
  if (!s.insetAnim || isReduced(s)) return s.insetCur
  const t = clamp((now - s.insetT0) / INSET_MS, 0, 1)
  if (t >= 1) {
    s.insetCur = { ...s.inset }
    s.insetAnim = false
    return s.insetCur
  }
  const e = insetEase(t)
  s.insetCur = {
    left: s.insetFrom.left + (s.inset.left - s.insetFrom.left) * e,
    right: s.insetFrom.right + (s.inset.right - s.insetFrom.right) * e,
    bottom: s.insetFrom.bottom + (s.inset.bottom - s.insetFrom.bottom) * e,
  }
  return s.insetCur
}

export function viewAt(s: AdapterState, now: number, dominant: SceneId): ViewProjection {
  if (s.cssW <= 1 || s.cssH <= 1) measureCss(s)
  return computeView(dominant, s.cssW, s.cssH, insetAt(s, now))
}
