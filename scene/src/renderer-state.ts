// Mutable state shared by the renderer modules: GPU resources, pipelines, size-dependent targets and
// per-frame scratch. Created by initRendererState() and wired by createRenderer().
import type * as V from 'vgpu'
import type { MipLevel } from './texpack'
import type { RenderConfig } from './settings/schema'
import type { SunModel } from './renderer-sun'
import type { Api, Shaders } from './renderer-types'
import type { PlanetTexKey } from './renderer-assets'
import type { BodyScreen } from './renderer-planets'
import type { CamerasApi } from './renderer-cameras'
import type { Targets } from './renderer-targets'

export interface RendererState {
  api: Api
  gpu: V.Gpu
  sh: Shaders
  cfg: RenderConfig
  levels: number
  timer: V.Timer | undefined
  tonemap: number | undefined
  samp: ReturnType<Api['sampler']>
  earthSamp: ReturnType<Api['sampler']>
  skySamp: ReturnType<Api['sampler']>
  sun: SunModel
  dayTex: V.Texture
  oceanTex: V.Texture
  cloudsTex: V.Texture
  planetTex: Record<PlanetTexKey, V.Texture>
  skyTex: V.Texture
  upload: (
    tex: V.Texture,
    data: Uint8Array,
    w: number,
    h: number,
    ch: number,
    levels?: MipLevel[],
  ) => void
  mips: (w: number, h: number) => number
  sunFx: V.Effect
  sunSim: V.Compute
  sunLoops: V.Draw
  sunParticles: V.Draw
  pulsarFx: V.Effect
  pulsarLines: V.Draw
  earthFx: V.Effect
  planetsFx: V.Effect
  mapBuf: V.StorageBuffer
  mapData: Float32Array<ArrayBuffer> | null
  mapFx: V.Effect
  mapOrbitBuf: V.StorageBuffer
  mapOrbitData: Float32Array<ArrayBuffer> | null
  mapOrbits: V.Draw
  sunMapFx: V.Effect
  earthMapFx: V.Effect
  planetsMapFx: V.Effect
  pulsarMapFx: V.Effect
  ftlSim: V.Compute
  ftlStars: V.Draw
  ftlBg: V.Effect
  haze: V.Effect
  ftlBlurH: V.Effect
  ftlBlurV: V.Effect
  downs: V.Effect[]
  ups: V.Effect[]
  blend: V.Effect
  composite: V.Effect
  fxaa: V.Effect
  size: [number, number]
  tg: Targets
  cameras: CamerasApi
  frameIndex: number
  bodyScreen: BodyScreen | null
  lastTime: number
  background: Promise<unknown>
}
