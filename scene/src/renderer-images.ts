// Texture uploads, target resizing, pipeline prewarm and live config updates.
import type * as V from 'vgpu'
import { PLANET_BODY } from './camera-scenes'
import {
  PLANET_TEX_SRGB,
  type EarthImages,
  type PlanetImages,
  type PlanetTexKey,
  type SkyImage,
} from './renderer-assets'
import type { MipLevel } from './texpack'
import type { RendererState } from './renderer-state'
import { bindTargets, destroyTargets, makeTargets } from './renderer-targets'
import type { SceneId } from './renderer-types'
import type { RenderConfig } from './settings/schema'

export function setEarthImages(s: RendererState, img: EarthImages) {
  const { texture } = s.api
  const d = texture(s.gpu, {
    kind: '2d',
    size: [img.day.width, img.day.height],
    format: 'rgba8unorm-srgb',
    usage: ['texture_binding', 'copy_dst'],
    mipLevelCount: s.mips(img.day.width, img.day.height),
    label: 'earth-day',
  })
  s.upload(d, img.day.rgba, img.day.width, img.day.height, 4, img.day.mips)
  const o = texture(s.gpu, {
    kind: '2d',
    size: [img.ocean.width, img.ocean.height],
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
    mipLevelCount: s.mips(img.ocean.width, img.ocean.height),
    label: 'earth-ocean',
  })
  s.upload(o, img.ocean.r, img.ocean.width, img.ocean.height, 1, img.ocean.mips)
  s.earthFx.set({ day: d, ocean: o })
  // Planets (Earth in the lunar sky) and the map sample the same textures.
  s.planetsFx.set({ dayTex: d, oceanTex: o })
  s.earthMapFx.set({ day: d, ocean: o })
  s.planetsMapFx.set({ dayTex: d, oceanTex: o })
  s.dayTex.destroy()
  s.oceanTex.destroy()
  s.dayTex = d
  s.oceanTex = o
}

export function setEarthClouds(
  s: RendererState,
  im: { width: number; height: number; r: Uint8Array; mips?: MipLevel[] },
) {
  const c = s.api.texture(s.gpu, {
    kind: '2d',
    size: [im.width, im.height],
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
    mipLevelCount: s.mips(im.width, im.height),
    label: 'earth-clouds',
  })
  s.upload(c, im.r, im.width, im.height, 1, im.mips)
  s.earthFx.set({ clouds: c })
  s.planetsFx.set({ cloudsTex: c })
  s.earthMapFx.set({ clouds: c })
  s.planetsMapFx.set({ cloudsTex: c })
  s.cloudsTex.destroy()
  s.cloudsTex = c
}

// Equirect planet maps (RGBA8; greyscale maps use .r). Mipmapped on the CPU.
export function setPlanetImages(s: RendererState, img: PlanetImages) {
  for (const k of Object.keys(img) as PlanetTexKey[]) {
    const im = img[k]
    if (!im) continue
    const tx = s.api.texture(s.gpu, {
      kind: '2d',
      size: [im.width, im.height],
      format: PLANET_TEX_SRGB[k] ? 'rgba8unorm-srgb' : 'rgba8unorm',
      usage: ['texture_binding', 'copy_dst'],
      mipLevelCount: s.mips(im.width, im.height),
      label: k,
    })
    s.upload(tx, im.rgba, im.width, im.height, 4, im.mips)
    s.planetsFx.set({ [k]: tx } as any)
    s.planetsMapFx.set({ [k]: tx } as any)
    s.planetTex[k].destroy()
    s.planetTex[k] = tx
  }
}

// Sky map (NASA Deep Star Maps 2020): sRGB equirect, mipmapped on the CPU.
// null binds the 1x1 black placeholder -> pure procedural starfield (Baja).
export function setSkyImage(s: RendererState, im: SkyImage | null) {
  const old = s.skyTex
  const tx = s.api.texture(s.gpu, {
    kind: '2d',
    size: im ? [im.width, im.height] : [1, 1],
    format: 'rgba8unorm-srgb',
    usage: ['texture_binding', 'copy_dst'],
    ...(im ? { mipLevelCount: s.mips(im.width, im.height) } : {}),
    label: im ? 'sky-map' : 'sky-placeholder',
  })
  s.upload(
    tx,
    im ? im.rgba : new Uint8Array([0, 0, 0, 0]),
    im ? im.width : 1,
    im ? im.height : 1,
    4,
    im?.mips,
  )
  s.skyTex = tx
  s.sunFx.set({ skyTex: tx })
  s.pulsarFx.set({ skyTex: tx })
  s.earthFx.set({ skyTex: tx })
  s.planetsFx.set({ skyTex: tx })
  s.sunMapFx.set({ skyTex: tx })
  s.pulsarMapFx.set({ skyTex: tx })
  s.earthMapFx.set({ skyTex: tx })
  s.planetsMapFx.set({ skyTex: tx })
  s.ftlBg.set({ skyTex: tx })
  old.destroy()
}

export function resizeTargets(s: RendererState, next: readonly [number, number]) {
  if (next[0] === s.size[0] && next[1] === s.size[1]) return
  s.size = [next[0], next[1]]
  const old = s.tg
  s.tg = makeTargets(s)
  bindTargets(s)
  destroyTargets(old)
}

type CompileGroup = 'sol' | 'pulsar' | 'tierra' | 'planets' | 'map' | 'ftl'

const groupOf = (id: SceneId): CompileGroup =>
  PLANET_BODY[id] !== undefined ? 'planets' : (id as CompileGroup)

// Pipeline compiles, grouped by what needs them. `prewarm(out)` waits for all of them (bake, the
// debug page). `prewarm(out, first)` waits only for the passes every frame uses plus the scenes in
// `first` (the view the page opens on), then compiles the rest in the background: the home map's
// first frame does not wait for the Sun's or the planets' shaders.
function compileGroups(s: RendererState) {
  const scene = s.tg.scene
  return {
    sol: () => [
      s.sunFx.compile(scene),
      s.sunSim.compile(),
      s.sunParticles.compile(scene),
      s.sunLoops.compile(scene),
    ],
    pulsar: () => [s.pulsarFx.compile(scene), s.pulsarLines.compile(scene)],
    tierra: () => [s.earthFx.compile(scene)],
    planets: () => [s.planetsFx.compile(scene)],
    map: () => [
      s.mapFx.compile(scene),
      s.mapOrbits.compile(scene),
      s.sunMapFx.compile(scene),
      s.earthMapFx.compile(scene),
      s.planetsMapFx.compile(scene),
      s.pulsarMapFx.compile(scene),
    ],
    ftl: () => [
      s.ftlSim.compile(),
      s.ftlStars.compile(scene),
      s.ftlBg.compile(scene),
      s.ftlBlurH.compile(s.tg.blurA),
      s.ftlBlurV.compile(s.tg.blurB),
    ],
  }
}

export async function prewarm(s: RendererState, out: V.Target, first?: readonly SceneId[]) {
  const compileScene = compileGroups(s)
  const core = [
    s.haze.compile(s.tg.hazed),
    s.downs[0]!.compile(s.tg.down[0]!),
    s.ups[0]!.compile(s.tg.up[0]!),
    s.blend.compile(s.tg.scene),
    s.composite.compile(out),
    s.fxaa.compile(out),
  ]
  const groups = Object.keys(compileScene) as CompileGroup[]
  const now = first ? [...new Set(first.map(groupOf))] : groups
  await Promise.all([...core, ...now.flatMap((g) => compileScene[g]())])
  const nowSet = new Set(now)
  const later = groups.filter((g) => !nowSet.has(g))
  if (later.length) {
    s.background = Promise.all(later.flatMap((g) => compileScene[g]())).catch((e) =>
      console.error('[renderer] background compile', e),
    )
  }
}

// Live settings: counts, steps and gains are read per frame; only a change of
// the bloom pyramid depth needs new targets.
export function setConfig(s: RendererState, next: RenderConfig) {
  const halfChanged = next.ftlBlurHalf !== s.cfg.ftlBlurHalf
  s.cfg = next
  if (next.bloomMips !== s.levels || halfChanged) {
    if (next.bloomMips !== s.levels) s.levels = next.bloomMips
    const old = s.tg
    s.tg = makeTargets(s)
    bindTargets(s)
    destroyTargets(old)
  }
}
