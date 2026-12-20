// Shared map types: camera, view, projection and screen-space body layout.
import type { BodyId } from './api/contract'

export interface MapCamera {
  yaw: number
  pitch: number
  dist: number
  target: [number, number, number]
}

export interface MapView {
  pos: [number, number, number]
  right: [number, number, number]
  up: [number, number, number]
  fwd: [number, number, number]
  dist: number
  focal: number
  /** Principal point (CSS px): where the optical axis meets the canvas. */
  cx: number
  cy: number
}

/** Principal point in CSS px, canvas-relative. The canvas centre unless a panel takes part of it. */
export type MapPrincipal = readonly [number, number]

export interface ProjectedPoint {
  x: number
  y: number
  zv: number
}

export interface MapBody {
  id: BodyId
  /** CSS pixels relative to the canvas box. */
  x: number
  y: number
  r: number
  /** 0 none, 1 solar orbit, 2 orbit around Earth (Luna). */
  orbit: 0 | 1 | 2
  /** Screen-space ellipse semi-axes (0: world orbits draw in orbits.wgsl). */
  rx: number
  ry: number
  visible: boolean
}

export interface MapLayout {
  bodies: MapBody[]
  /** Unused by the 3D world; kept for layout compatibility. */
  orbitK: number
  w: number
  h: number
  /** Lowest vertical pan: always 0 (no portrait tall world). */
  panMin: number
}

export interface MapProjectedBody {
  id: BodyId
  x: number
  y: number
  r: number
  depth: number
  visible: boolean
  /** Near-camera fade, 0..1: bodies much closer to the camera than the target fade out. */
  fade: number
  world: [number, number, number]
  radius: number
}

export interface MapWorldBody {
  id: BodyId
  /** World radius in units. */
  radius: number
  /** 0 none, 1 solar orbit, 2 orbit around Earth (Luna). */
  orbit: 0 | 1 | 2
  /** Orbit centre in world units (the Sun at the origin; Luna's is Earth). */
  center: [number, number, number]
  orbitDist: number
  /** Orbit phase in radians (0 when not orbiting). */
  phase: number
  /** World position in units. */
  pos: [number, number, number]
}

/** Map camera uniforms shared by the projected map and the renderer's per-frame state. */
export interface MapUniformCam {
  /** World position, rotation rows of world->view, distance and focal length. */
  pos: [number, number, number]
  rowX: [number, number, number]
  rowY: [number, number, number]
  rowZ: [number, number, number]
  dist: number
  focal: number
  cx: number
  cy: number
  aspect: number
  time: number
}

export interface ProjectedMap {
  layout: MapLayout
  bodies: MapProjectedBody[]
  orbits: Float32Array<ArrayBuffer>
  cam: MapUniformCam
}
