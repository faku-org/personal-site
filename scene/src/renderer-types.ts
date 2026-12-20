// Scene ids, shader set, per-frame RenderState and pulsar state.
import type * as V from 'vgpu'
import type { OrbitPose, ViewProjection } from './camera-types'

export type Api = Pick<
  typeof V,
  'effect' | 'draw' | 'compute' | 'storage' | 'target' | 'sampler' | 'texture'
>

export type SceneId =
  | 'sol'
  | 'pulsar'
  | 'tierra'
  | 'luna'
  | 'marte'
  | 'jupiter'
  | 'saturno'
  | 'neptuno'
  | 'ftl'
  | 'map'

export const SCENES: SceneId[] = [
  'sol',
  'pulsar',
  'tierra',
  'luna',
  'marte',
  'jupiter',
  'saturno',
  'neptuno',
  'ftl',
]

export interface Shaders {
  sun: V.ShaderSource
  sunSim: V.ShaderSource
  sunParticles: V.ShaderSource
  sunLoops: V.ShaderSource
  pulsar: V.ShaderSource
  pulsarLines: V.ShaderSource
  earth: V.ShaderSource
  planets: V.ShaderSource
  ftlSim: V.ShaderSource
  ftlStars: V.ShaderSource
  ftlBg: V.ShaderSource
  map: V.ShaderSource
  orbits: V.ShaderSource
  ftlBlur: V.ShaderSource
  haze: V.ShaderSource
  bloomDown: V.ShaderSource
  bloomUp: V.ShaderSource
  blend: V.ShaderSource
  composite: V.ShaderSource
  fxaa: V.ShaderSource
}

export interface PulsarState {
  tempK: number
  axisTiltX: number // degrees about camera X
  axisTiltY: number // degrees about world Y
  spinPeriod: number // seconds per rotation
  disk: boolean
  diskIntensity: number // 0..100
}

export const PULSAR_DEFAULT_STATE: PulsarState = {
  tempK: 54000,
  axisTiltX: 20,
  axisTiltY: 18,
  spinPeriod: 1.25,
  disk: true,
  diskIntensity: 40,
}

export const PULSAR_K = 54000

export interface MapRenderBody {
  id: string
  /** Projected centre and radius in CSS px relative to the canvas. */
  x: number
  y: number
  r: number
  /** Camera depth (world units): larger is farther; draw back to front. */
  depth: number
  visible: boolean
  /** Near-camera fade, 0..1 (bodies between the camera and the target fade out). */
  fade: number
  /** World position and radius in map units. */
  world: [number, number, number]
  radius: number
}

export interface MapRenderState {
  data: Float32Array<ArrayBuffer>
  selected: number
  highlight: number
  moon: number
  /** CSS canvas size. */
  w: number
  h: number
  /** Projected bodies in MAP_BODIES order (CSS px). */
  bodies: MapRenderBody[]
  /** World orbits: 2 vec4f per body (centre + d, orbit type + phase) (scene/src/map.ts). */
  orbits: Float32Array<ArrayBuffer>
  /**
   * The body the camera is parked at, leaving or entering, and how close the camera is to its parked
   * view (`w`, 0..1). Its tile is drawn at scene quality over the whole viewport, and the look
   * (exposure, bloom, tonemap, veil) mixes from the map's to the body's by `w`.
   */
  focus?: { id: string; w: number }
  /** Map camera: world position, rotation rows of world->view, distance and focal length. */
  cam: {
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
}

export interface RenderState {
  time: number // seconds since start; frozen for still frames
  dt: number // seconds; 0 for still frames
  a: SceneId
  b?: SceneId // second scene while crossfading
  mix: number // 0 = a, 1 = b
  flash: number // exit flash 0..1
  velocity: number // FTL velocity 0..1
  fovDeg: number // FTL field of view
  scroll: number // FTL tunnel scroll (integrated on the CPU)
  sunset?: boolean // test hook: camera with the Sun right behind the limb (planets with air, Earth)
  sunsetOffDeg?: number // override: how far inside the geometric limb the Sun centre sits, deg
  camTime?: number // planet scenes: time used for camera + body spin (flow still runs on `time`); test/bake hook
  adaptEV?: number // eye-adaptation offset in stops (0 = adapted)
  starK?: number // pulsar surface temperature override (test hook), K
  pulsar?: PulsarState
  /** Per-scene orbit camera override (from the controller). Missing scenes use their default camera. */
  orbit?: Partial<Record<SceneId, OrbitPose>>
  /** Off-axis principal point + framing zoom-out for the view inset. */
  view?: ViewProjection
  /** CSS size of the canvas for exact screen circles when internal targets are scaled. */
  css?: readonly [number, number]
  /** System map: packed layout buffer (scene/src/map.ts) and selected stop index. */
  map?: MapRenderState
}
