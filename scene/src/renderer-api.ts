// Renderer factory: assembles state, pipelines, targets and the public handle.
import type * as V from 'vgpu'
import { createCameras } from './renderer-cameras'
import {
  prewarm,
  resizeTargets,
  setConfig,
  setEarthClouds,
  setEarthImages,
  setPlanetImages,
  setSkyImage,
} from './renderer-images'
import { initRendererState } from './renderer-init'
import type { EarthImages, PlanetImages, SkyImage } from './renderer-assets'
import type { BodyScreen } from './renderer-planets'
import { initPipelines } from './renderer-pipelines'
import { render } from './renderer-render'
import { triggerEruption as triggerSunEruption } from './renderer-sun'
import { bindTargets, makeTargets } from './renderer-targets'
import type { Api, RenderState, SceneId, Shaders } from './renderer-types'
import type { RenderConfig } from './settings/schema'

export function createRenderer(
  api: Api,
  gpu: V.Gpu,
  sh: Shaders,
  opts: {
    size: readonly [number, number]
    timer?: V.Timer
    tonemap?: number
    config?: RenderConfig
  },
) {
  const s = initRendererState(api, gpu, sh, opts)
  initPipelines(s)
  s.tg = makeTargets(s)
  bindTargets(s)
  s.cameras = createCameras()
  return {
    render: (f: V.Frame, out: V.Target, st: RenderState) => render(s, f, out, st),
    resize: (next: readonly [number, number]) => resizeTargets(s, next),
    prewarm: (out: V.Target, first?: readonly SceneId[]) => prewarm(s, out, first),
    /** Resolves when the pipelines `prewarm(out, first)` left for later are compiled. */
    prewarmed: () => s.background,
    setEarthImages: (img: EarthImages) => setEarthImages(s, img),
    setEarthClouds: (im: { width: number; height: number; r: Uint8Array; mips?: unknown }) =>
      setEarthClouds(s, im as Parameters<typeof setEarthClouds>[1]),
    setPlanetImages: (img: PlanetImages) => setPlanetImages(s, img),
    setSkyImage: (im: SkyImage | null) => setSkyImage(s, im),
    setConfig: (next: RenderConfig) => setConfig(s, next),
    triggerEruption: () => triggerSunEruption(s.sun, s.lastTime),
    get size() {
      return s.size
    },
    get config() {
      return s.cfg
    },
    // Screen geometry of the framed body in CSS pixels relative to the canvas
    // (updated every frame; null during FTL travel / transitions / no body).
    getBodyScreen: (): BodyScreen | null => (s.bodyScreen ? { ...s.bodyScreen } : null),
  }
}

export type Renderer = ReturnType<typeof createRenderer>
