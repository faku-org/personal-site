// Base renderer state: samplers, sun model, placeholder textures and upload helpers.
import type * as V from 'vgpu'
import { ALTA_CONFIG } from './settings/apply'
import { mipChain, type MipLevel } from './texpack'
import { createSunModel } from './renderer-sun'
import { PLANET_TEX_SRGB, type PlanetTexKey } from './renderer-assets'
import type { Api, Shaders } from './renderer-types'
import type { RendererState } from './renderer-state'

interface RendererOptions {
  size: readonly [number, number]
  timer?: V.Timer
  tonemap?: number
  config?: RendererState['cfg']
}

// 1x1 placeholder colour per planet slot until the real map is uploaded.
const PLANET_TEX_FLAT: Record<PlanetTexKey, number> = {
  lunaTex: 120,
  lunaHeight: 128,
  marsTex: 120,
  marsHeight: 128,
  jupiterTex: 120,
  saturnTex: 120,
  ringTex: 0,
  neptuneTex: 120,
  ioTex: 120,
  europaTex: 120,
  ganymedeTex: 120,
  callistoTex: 120,
}

function createSamplers(s: RendererState) {
  const { sampler } = s.api
  s.samp = sampler(s.gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  })
  s.earthSamp = sampler(s.gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
  } as any)
  // Sky map: equirect (wraps in longitude), full mip chain, max anisotropy.
  s.skySamp = sampler(s.gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 16,
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
  } as any)
}

function mips(w: number, h: number) {
  return Math.floor(Math.log2(Math.max(w, h))) + 1
}

function uploadTexture(
  s: RendererState,
  tex: V.Texture,
  data: Uint8Array,
  w: number,
  h: number,
  ch: number,
  levels?: MipLevel[],
) {
  const q = s.gpu.gpu.queue
  ;(levels ?? mipChain(data, w, h, ch)).forEach((lv, i) => {
    q.writeTexture(
      { texture: tex.gpu, mipLevel: i },
      lv.data as unknown as AllowSharedBufferSource,
      { bytesPerRow: lv.w * ch, rowsPerImage: lv.h },
      [lv.w, lv.h],
    )
  })
}

function createEarthTextures(s: RendererState) {
  const { texture } = s.api
  s.dayTex = texture(s.gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'rgba8unorm-srgb',
    usage: ['texture_binding', 'copy_dst'],
    label: 'earth-day-placeholder',
  })
  s.oceanTex = texture(s.gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
    label: 'earth-ocean-placeholder',
  })
  s.cloudsTex = texture(s.gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
    label: 'earth-clouds-placeholder',
  })
  s.upload(s.dayTex, new Uint8Array([20, 40, 80, 0]), 1, 1, 4)
  s.upload(s.cloudsTex, new Uint8Array([0]), 1, 1, 1)
  s.upload(s.oceanTex, new Uint8Array([255]), 1, 1, 1)
}

function createPlanetTextures(s: RendererState) {
  const { texture } = s.api
  s.planetTex = {} as Record<PlanetTexKey, V.Texture>
  for (const k of Object.keys(PLANET_TEX_SRGB) as PlanetTexKey[]) {
    s.planetTex[k] = texture(s.gpu, {
      kind: '2d',
      size: [1, 1],
      format: PLANET_TEX_SRGB[k] ? 'rgba8unorm-srgb' : 'rgba8unorm',
      usage: ['texture_binding', 'copy_dst'],
      label: `${k}-placeholder`,
    })
    const v = PLANET_TEX_FLAT[k]
    s.upload(s.planetTex[k], new Uint8Array([v, v, v, k === 'ringTex' ? 0 : 255]), 1, 1, 4)
  }
}

function createSkyTexture(s: RendererState) {
  // Sky map placeholder: black with alpha 0 -> the shader treats it as "no map"
  // and keeps the full procedural starfield until a real map is bound.
  s.skyTex = s.api.texture(s.gpu, {
    kind: '2d',
    size: [1, 1],
    format: 'rgba8unorm-srgb',
    usage: ['texture_binding', 'copy_dst'],
    label: 'sky-placeholder',
  })
  s.upload(s.skyTex, new Uint8Array([0, 0, 0, 0]), 1, 1, 4)
}

export function initRendererState(
  api: Api,
  gpu: V.Gpu,
  sh: Shaders,
  opts: RendererOptions,
): RendererState {
  const cfg = opts.config ?? ALTA_CONFIG
  const s = {
    api,
    gpu,
    sh,
    cfg,
    levels: cfg.bloomMips,
    timer: opts.timer,
    tonemap: opts.tonemap,
    size: [opts.size[0], opts.size[1]] as [number, number],
    frameIndex: 0,
    bodyScreen: null,
    lastTime: 0,
    background: Promise.resolve(),
  } as unknown as RendererState
  s.sun = createSunModel(api, gpu)
  createSamplers(s)
  s.mips = mips
  s.upload = (tex, data, w, h, ch, levels) => uploadTexture(s, tex, data, w, h, ch, levels)
  createEarthTextures(s)
  createPlanetTextures(s)
  createSkyTexture(s)
  return s
}
