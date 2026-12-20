// Off-axis view framing and zoom bounds of the orbit camera.
import { clamp, tanOf, type ViewInsets, type ViewProjection } from './camera-types'
import { FIT_MARGIN } from './camera-scenes'
import { sceneBaseFov, sceneDefaultOrbit } from './camera-orbit'

// Radial extent that must fit inside the free area, in body radii.
const SCENE_FIT_R: Record<string, number> = {
  sol: 1.85, // corona margin
  pulsar: 1.35,
  tierra: 1.06,
  luna: 1.06,
  marte: 1.06,
  jupiter: 1.06,
  saturno: 2.42, // rings (outer edge 2.3267)
  neptuno: 1.06,
}

// Per-scene closest orbit distance in body radii. Max stays 2.5 x the default distance.
const SCENE_CLOSE_MIN: Partial<Record<string, number>> = {
  sol: 1.9,
  tierra: 1.35,
  luna: 1.35,
  marte: 1.35,
  jupiter: 1.35,
  saturno: 1.5,
  neptuno: 1.35,
}

/** Principal-point offset (NDC) that puts the view's centre at the middle of the free area. */
export function insetLens(
  cssW: number,
  cssH: number,
  inset: ViewInsets,
): { lensX: number; lensY: number } {
  const W = Math.max(cssW, 1)
  const H = Math.max(cssH, 1)
  const left = Math.max(0, inset.left ?? 0)
  const right = Math.max(0, inset.right ?? 0)
  const bottom = Math.max(0, inset.bottom ?? 0)
  return {
    lensX: clamp((left - right) / W, -0.95, 0.95),
    lensY: clamp(bottom / H, 0, 0.95),
  }
}

/**
 * Off-axis view: the full viewport stays covered, the body is centred at the free area's centre
 * (viewport minus left/right/bottom insets) and the framing zooms out when needed so the body
 * plus its margin (corona, rings) fits inside the free area.
 */
export function computeView(
  id: string,
  cssW: number,
  cssH: number,
  inset: ViewInsets,
): ViewProjection {
  const W = Math.max(cssW, 1)
  const H = Math.max(cssH, 1)
  const left = Math.max(0, inset.left ?? 0)
  const right = Math.max(0, inset.right ?? 0)
  const bottom = Math.max(0, inset.bottom ?? 0)
  const freeW = Math.max(1, W - left - right)
  const freeH = Math.max(1, H - bottom)
  const { lensX, lensY } = insetLens(W, H, inset)
  const fitR = SCENE_FIT_R[id]
  const fov = sceneBaseFov(id)
  let fit = 1
  if (fitR !== undefined && fov > 0) {
    const D0 = sceneDefaultOrbit(id, 0).dist
    const tan = tanOf(fov)
    const r0 = ((H / 2) * (1 / Math.sqrt(Math.max(D0 * D0 - 1, 1e-6)))) / tan
    const allowed = FIT_MARGIN * Math.min(freeW, freeH) * 0.5
    fit = Math.max(1, (fitR * r0) / Math.max(allowed, 1e-3))
  }
  return { lensX, lensY, fit }
}

export function zoomBounds(
  id: string,
  cssW: number,
  cssH: number,
  inset: ViewInsets,
): { min: number; max: number } {
  const fov = sceneBaseFov(id)
  if (fov <= 0) return { min: 0, max: 0 }
  const D0 = sceneDefaultOrbit(id, 0).dist
  const max = 2.5 * D0
  const closeMin = SCENE_CLOSE_MIN[id]
  if (closeMin !== undefined) return { min: closeMin, max }
  // Pulsar keeps its inset-aware framing floor.
  const view = computeView(id, cssW, cssH, inset)
  const fitR = SCENE_FIT_R[id] ?? 1
  const H = Math.max(cssH, 1)
  const W = Math.max(cssW, 1)
  const left = Math.max(0, inset.left ?? 0)
  const right = Math.max(0, inset.right ?? 0)
  const bottom = Math.max(0, inset.bottom ?? 0)
  const freeW = Math.max(1, W - left - right)
  const freeH = Math.max(1, H - bottom)
  const allowed = FIT_MARGIN * Math.min(freeW, freeH) * 0.5
  const f = H / 2 / (tanOf(fov) * view.fit)
  const min = Math.max(1.5, Math.sqrt(1 + ((fitR * f) / Math.max(allowed, 1e-3)) ** 2))
  return { min: Math.min(min, D0), max }
}

/**
 * Where a scene frames its body at the default pose, in canvas CSS px (y down): the disc of the body
 * (the scene's `r` in units of its own radius is 1) with the given inset. Null for scenes without a
 * body (the FTL tunnel).
 */
export function focusDisc(
  id: string,
  cssW: number,
  cssH: number,
  inset: ViewInsets = {},
): { x: number; y: number; r: number } | null {
  const fov = sceneBaseFov(id)
  if (fov <= 0) return null
  const W = Math.max(cssW, 1)
  const H = Math.max(cssH, 1)
  const view = computeView(id, W, H, inset)
  const D0 = sceneDefaultOrbit(id, 0).dist
  const r0 = ((H / 2) * (1 / Math.sqrt(Math.max(D0 * D0 - 1, 1e-6)))) / tanOf(fov)
  return { x: (view.lensX + 1) * 0.5 * W, y: (1 - view.lensY) * 0.5 * H, r: r0 / view.fit }
}
