// Scene pass drawing and compute dispatch for every scene id.
import type * as V from 'vgpu'
import { PLANET_BODY } from './camera-scenes'
import { CLEAR } from './renderer-const'
import type { RendererState } from './renderer-state'
import type { RenderState, SceneId } from './renderer-types'

export const spanOf = (s: RendererState, name: string) =>
  s.timer ? { timer: s.timer.span(name) } : {}

function drawSunPass(p: V.FramePass, s: RendererState) {
  p.draw(s.sunFx)
  if (!s.cfg.particles) return
  p.draw(s.sunLoops)
  p.draw(s.sunParticles, { instances: s.cfg.cmeCount })
}

function drawFtlPass(p: V.FramePass, s: RendererState) {
  p.draw(s.ftlBg)
  p.draw(s.ftlStars, { instances: s.cfg.ftlStars })
}

function drawScenePass(p: V.FramePass, s: RendererState, id: SceneId) {
  switch (id) {
    case 'sol':
      drawSunPass(p, s)
      break
    case 'pulsar':
      p.draw(s.pulsarFx)
      p.draw(s.pulsarLines)
      break
    case 'tierra':
      p.draw(s.earthFx)
      break
    case 'map':
      p.draw(s.mapFx)
      break
    case 'ftl':
      drawFtlPass(p, s)
      break
    default:
      if (PLANET_BODY[id] !== undefined) p.draw(s.planetsFx)
      else drawFtlPass(p, s)
  }
}

export function drawScene(s: RendererState, f: V.Frame, id: SceneId, out: V.Target, name: string) {
  f.pass({ target: out, clear: CLEAR, ...spanOf(s, name) }, (p) => drawScenePass(p, s, id))
}

export function computeScene(s: RendererState, f: V.Frame, id: SceneId, st?: RenderState) {
  // The map draws the Sun's plasma when the camera is parked at, or moving to or from, the Sun.
  const sun = id === 'sol' || (id === 'map' && st?.map?.focus?.id === 'sol')
  if (sun && s.cfg.particles)
    f.computePass((p) => p.dispatch(s.sunSim, Math.ceil(s.cfg.cmeCount / 64)))
  if (id === 'ftl') f.computePass((p) => p.dispatch(s.ftlSim, Math.ceil(s.cfg.ftlStars / 64)))
}
