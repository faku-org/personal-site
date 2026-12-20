// Size-dependent render targets and their pipeline bindings.
import type * as V from 'vgpu'
import { FTL_BLUR_STRIDE, HDR } from './renderer-const'
import type { RendererState } from './renderer-state'

export interface Targets {
  scene: V.Target
  sceneA: V.Target
  sceneB: V.Target
  hazed: V.Target
  blurA: V.Target
  blurB: V.Target
  ldr: V.Target
  down: V.Target[]
  up: V.Target[]
}

function mk(api: RendererState['api'], gpu: V.Gpu, s: readonly [number, number], label: string) {
  return api.target(gpu, { size: s, format: HDR, label })
}

function halfSize(size: readonly [number, number]): [number, number] {
  return [Math.max(1, Math.ceil(size[0] / 2)), Math.max(1, Math.ceil(size[1] / 2))]
}

export function makeTargets(s: RendererState): Targets {
  const { size, cfg } = s
  const lv = (i: number): [number, number] => [
    Math.max(1, Math.round(size[0] / 2 ** (i + 1))),
    Math.max(1, Math.round(size[1] / 2 ** (i + 1))),
  ]
  const blurSize = cfg.ftlBlurHalf ? halfSize(size) : size
  return {
    scene: mk(s.api, s.gpu, size, 'scene'),
    sceneA: mk(s.api, s.gpu, size, 'scene-a'),
    sceneB: mk(s.api, s.gpu, size, 'scene-b'),
    hazed: mk(s.api, s.gpu, size, 'hazed'),
    blurA: mk(s.api, s.gpu, blurSize, 'blur-a'),
    blurB: mk(s.api, s.gpu, blurSize, 'blur-b'),
    ldr: s.api.target(s.gpu, { size, format: 'rgba8unorm', label: 'ldr' }),
    down: Array.from({ length: s.levels }, (_, i) => mk(s.api, s.gpu, lv(i), `down-${i}`)),
    up: Array.from({ length: s.levels - 1 }, (_, i) => mk(s.api, s.gpu, lv(i), `up-${i}`)),
  }
}

export function destroyTargets(t: Targets) {
  for (const x of [
    t.scene,
    t.sceneA,
    t.sceneB,
    t.hazed,
    t.blurA,
    t.blurB,
    t.ldr,
    ...t.down,
    ...t.up,
  ])
    (x as unknown as { destroy?: () => void }).destroy?.()
}

export function bindTargets(s: RendererState) {
  const { tg, levels, size, cfg } = s
  s.haze.set({ scene: tg.scene })
  // Half-res targets (Baja) halve the tap spacing: same kernel size in screen px.
  const bs = cfg.ftlBlurHalf ? FTL_BLUR_STRIDE / 2 : FTL_BLUR_STRIDE
  s.ftlBlurH.set({ src: tg.hazed, params: { texel: tg.blurA.texelSize, dir: [bs, 0] } })
  s.ftlBlurV.set({ src: tg.blurA, params: { texel: tg.blurB.texelSize, dir: [0, bs] } })
  for (let i = 0; i < levels; i++) {
    const src = i === 0 ? tg.hazed : tg.down[i - 1]!
    s.downs[i]!.set({ src, params: { texel: src.texelSize } })
  }
  // up[i] = down[i] + tent(up[i+1]); the coarsest up reads down[last].
  for (let i = 0; i < levels - 1; i++) {
    const low = i === levels - 2 ? tg.down[levels - 1]! : tg.up[i + 1]!
    s.ups[i]!.set({ low, cur: tg.down[i]!, params: { texel: low.texelSize, radius: 1, weight: 1 } })
  }
  s.blend.set({ a: tg.sceneA, b: tg.sceneB })
  s.composite.set({
    scene: tg.hazed,
    bloomTex: tg.up[0]!,
    blurTex: tg.blurB,
    params: { aspect: size[0] / size[1], bloomNorm: 1 / levels },
  })
  s.fxaa.set({ src: tg.ldr, params: { texel: [1 / size[0], 1 / size[1]] } })
  s.ftlStars.set({ view: { resolution: [size[0], size[1]], aspect: size[0] / size[1] } })
}
