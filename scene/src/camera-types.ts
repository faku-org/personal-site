// Camera math types and scalar helpers shared by the renderer and the scene controller.
// Pure functions and types: no DOM, no vgpu. Every body sits at the origin of its scene.

export type V3 = [number, number, number]

export interface OrbitPose {
  az: number // radians, unlimited (full turns)
  el: number // radians, clamped by the controller for user input
  dist: number // body radii
}

export interface Camera {
  pos: V3
  fwd: V3
  right: V3
  up: V3
}

export interface ViewProjection {
  /** Principal-point offset in NDC (the free area's centre). Full viewport stays covered. */
  lensX: number
  lensY: number
  /** Framing zoom-out (>= 1) so the body + margin fits inside the free area. */
  fit: number
}

export interface ViewInsets {
  left?: number
  right?: number
  bottom?: number
}

export const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b)
export const tanOf = (deg: number) => Math.tan((deg * Math.PI) / 360)
