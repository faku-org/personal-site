// Per-frame render orchestration: scene passes, blend, haze, bloom, composite and body silhouette.
import type * as V from 'vgpu'
import { CLEAR, FTL_EDGE_START } from './renderer-const'
import { LOOK, blackbodyRGB, mapLook } from './renderer-look'
import { drawMapScene } from './renderer-map'
import { computeScene, drawScene, spanOf } from './renderer-scene'
import type { RendererState } from './renderer-state'
import { PULSAR_K, type RenderState, type SceneId } from './renderer-types'
import { updateScene } from './renderer-update'

type Look = (typeof LOOK)[SceneId]

interface FrameCtx {
  s: RendererState
  f: V.Frame
  out: V.Target
  st: RenderState
  la: Look
  lb: Look
  m: number
  aspect: number
  v: number
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** The look a scene id has this frame: the map's already carries the focused body's (by its weight). */
function lookOf(st: RenderState, id: SceneId): Look {
  return id === 'map' ? mapLook(st.map?.focus) : LOOK[id]
}

/** The scene whose light colours the veil: the focused body once the map is mostly its view. */
function lightId(st: RenderState, id: SceneId): SceneId {
  const f = id === 'map' ? st.map?.focus : undefined
  return f && f.w > 0.5 && f.id in LOOK ? (f.id as SceneId) : id
}

function drawSceneInto(
  s: RendererState,
  f: V.Frame,
  id: SceneId,
  target: V.Target,
  st: RenderState,
  name: string,
) {
  if (id === 'map') drawMapScene(s, f, target, st, name)
  else drawScene(s, f, id, target, name)
}

function drawScenes(c: FrameCtx, ids: SceneId[], mixing: boolean) {
  const { s, f, st } = c
  const tg = s.tg
  if (!mixing) {
    drawSceneInto(s, f, ids[0]!, tg.scene, st, 'scene')
    return
  }
  drawSceneInto(s, f, ids[0]!, tg.sceneA, st, 'scene-a')
  drawSceneInto(s, f, ids[1]!, tg.sceneB, st, 'scene-b')
  s.blend.set({ blend: { t: st.mix } })
  f.pass({ target: tg.scene, clear: CLEAR, ...spanOf(s, 'blend') }, (p) => p.draw(s.blend))
}

function runHaze(c: FrameCtx) {
  const { s, f, st, aspect, v } = c
  const { cfg, size, tg } = s
  // Warp-bubble wall: just outside the frame edge, in edge coordinates (1 =
  // middle of an edge, ~1.19 = corner), so it does not depend on the FOV.
  const ringOn = cfg.motion && cfg.ftlRing && cfg.hazeStrength > 0 && v > 0.001
  const chromaUv = 0.75 / size[1]
  // The haze pass carries the FTL exit burst (so it blooms) and the
  // warp-bubble lens ring; background lensing is per ray in the scene
  // shaders (cfg.hazeStrength is passed to them).
  s.haze.set({
    params: {
      time: st.time,
      aspect,
      burst: st.flash,
      pad: 0,
      warpC: [0, 0, 0, ringOn ? 3 : 0],
      warpP: [ringOn ? v : 0, FTL_EDGE_START, 0, chromaUv],
    },
  })
  f.pass({ target: tg.hazed, clear: CLEAR, ...spanOf(s, 'haze') }, (p) => p.draw(s.haze))
  // Edge blur (separable, full or half res) only while moving under motion.
  if (cfg.motion && v > 0.001) {
    f.pass({ target: tg.blurA, clear: CLEAR, ...spanOf(s, 'ftlblur-h') }, (p) => p.draw(s.ftlBlurH))
    f.pass({ target: tg.blurB, clear: CLEAR, ...spanOf(s, 'ftlblur-v') }, (p) => p.draw(s.ftlBlurV))
  }
}

function runBloom(c: FrameCtx) {
  const { s, f, la, lb, m } = c
  // Bloom contributes nothing at 0 %: skip the whole pyramid.
  const bloomMix = lerp(la.bloom, lb.bloom, m) * s.cfg.bloomGain
  if (bloomMix > 0) {
    for (let i = 0; i < s.levels; i++)
      f.pass({ target: s.tg.down[i]!, clear: CLEAR, ...spanOf(s, `down${i}`) }, (p) =>
        p.draw(s.downs[i]!),
      )
    for (let i = s.levels - 2; i >= 0; i--)
      f.pass({ target: s.tg.up[i]!, clear: CLEAR, ...spanOf(s, `up${i}`) }, (p) =>
        p.draw(s.ups[i]!),
      )
  }
  return bloomMix
}

function lightTint(st: RenderState, domId: SceneId, dominant: Look) {
  if (domId === 'pulsar') {
    return blackbodyRGB(st.pulsar?.tempK ?? st.starK ?? PULSAR_K)
  }
  return dominant.tint
}

function glareState(c: FrameCtx) {
  const { s, st, la, lb, m, aspect } = c
  const ga = s.cameras.glareFor(st, st.a, aspect)
  const gb = st.b ? s.cameras.glareFor(st, st.b, aspect) : ga
  const wa = ga ? 1 - m : 0
  const wb = gb ? m : 0
  const gpos = (m < 0.5 ? ga : gb) ?? ga ?? gb ?? [0.5, 0.5]
  const veil = (la.veil * wa + lb.veil * wb) * s.cfg.veilGain
  const burst = (la.burst * wa + lb.burst * wb) * s.cfg.veilGain
  const dominant = m < 0.5 ? la : lb
  const domId = lightId(st, m < 0.5 ? st.a : (st.b ?? st.a))
  const tint = lightTint(st, domId, dominant)
  return {
    glare: [gpos[0], gpos[1], veil, burst],
    glareTint: [...tint, dominant.spike * s.cfg.veilGain],
    veilR: dominant.veilR,
  }
}

function setCompositeParams(c: FrameCtx, bloomMix: number) {
  const { s, st, la, lb, m, aspect, v } = c
  const light = glareState(c)
  s.composite.set({
    params: {
      aspect,
      bloom: bloomMix,
      exposure:
        Math.exp(lerp(Math.log(la.exposure), Math.log(lb.exposure), m)) *
        2 ** (st.adaptEV ?? 0) *
        s.cfg.exposure,
      flash: st.flash * 0.04,
      edgeBlur: s.cfg.motion ? v : 0,
      edgeStart: FTL_EDGE_START,
      time: st.time,
      pad: 0,
      glare: light.glare,
      glareTint: light.glareTint,
      tonemap: s.tonemap ?? lerp(la.tonemap, lb.tonemap, m),
      saturation: lerp(la.saturation, lb.saturation, m),
      veilR: light.veilR,
    },
  })
}

function updateBodyScreen(s: RendererState, out: V.Target, st: RenderState) {
  const raw = out as unknown as { dpr?: unknown }
  const dpr = typeof raw.dpr === 'number' && raw.dpr > 0 ? raw.dpr : 1
  const cssW = st.css ? st.css[0] : s.size[0] / dpr
  const cssH = st.css ? st.css[1] : s.size[1] / dpr
  s.bodyScreen = s.cameras.computeBodyScreen(st, cssW, cssH)
}

function runComposite(c: FrameCtx, bloomMix: number) {
  const { s, f, out, st } = c
  setCompositeParams(c, bloomMix)
  const compTarget = s.cfg.fxaa ? s.tg.ldr : out
  f.pass({ target: compTarget, clear: [0, 0, 0, 1], ...spanOf(s, 'composite') }, (p) =>
    p.draw(s.composite),
  )
  if (s.cfg.fxaa) {
    f.pass({ target: out, clear: [0, 0, 0, 1], ...spanOf(s, 'fxaa') }, (p) => p.draw(s.fxaa))
  }
  updateBodyScreen(s, out, st)
}

export function render(s: RendererState, f: V.Frame, out: V.Target, st: RenderState) {
  s.lastTime = st.time
  const ids: SceneId[] = st.b && st.mix > 0 ? [st.a, st.b] : [st.a]
  for (const id of ids) {
    updateScene(s, id, st)
    computeScene(s, f, id, st)
  }
  const mixing = ids.length === 2
  const la = lookOf(st, st.a)
  const lb = st.b ? lookOf(st, st.b) : la
  const m = mixing ? st.mix : 0
  const aspect = s.size[0] / s.size[1]
  const ftlW = (st.a === 'ftl' ? 1 - m : 0) + (st.b === 'ftl' ? m : 0)
  const v = st.velocity * ftlW
  const c: FrameCtx = { s, f, out, st, la, lb, m, aspect, v }
  drawScenes(c, ids, mixing)
  runHaze(c)
  const bloomMix = runBloom(c)
  runComposite(c, bloomMix)
}
