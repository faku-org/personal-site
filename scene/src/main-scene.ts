// Scene timeline and still frames of the standalone debug page.
import * as vgpu from 'vgpu'
import type { RenderState, SceneId } from './renderer'
import { resolveSettings } from './settings/apply'
import { BASE_JUMP_S, FADE_S, ADAPT_TAU, STILL_TIME, adaptDelta, bump, smooth } from './timeline'
import { POSTER_ALT, POSTERS, type MainState, type Timeline } from './main-state'

function isReduced(s: MainState) {
  return s.R.motion === 'reduced'
}

function resolve(s: MainState) {
  return resolveSettings(s.store.get(), s.store.getSystem(), s.autoTier, 2 ** s.exposureEv)
}

function adaptTo(s: MainState, from: SceneId, to: SceneId) {
  s.adaptEV = adaptDelta(from, to)
}

function finishTimeline(s: MainState, to: SceneId): RenderState {
  s.scene = to
  s.tl = undefined
  s.syncButtons()
  return stateAt(s, 0)
}

function applyFade(s: MainState, st: RenderState, tl: Timeline, u: number): RenderState {
  st.a = tl.from
  st.b = tl.to
  st.mix = smooth(0, FADE_S, u)
  st.velocity = 0
  if (u >= FADE_S) return finishTimeline(s, tl.to)
  return st
}

function applyFtlJump(s: MainState, st: RenderState, tl: Timeline, u: number): RenderState {
  const up = smooth(0, 0.9, u) ** 3
  const down = 1 - (1 - smooth(1.6, BASE_JUMP_S, u)) ** 3
  const v = u < 1.6 ? up : 1 - down
  st.velocity = Math.max(v, 0)
  st.fovDeg = 70 + 25 * st.velocity + 14 * bump(u, 0.25, 0.22) - 8 * bump(u, 2.35, 0.2)
  st.flash = bump(u, 2.3, 0.12)
  if (tl.from !== 'ftl') {
    st.a = tl.from
    st.b = 'ftl'
    st.mix = smooth(0.1, 0.7, u)
    if (u > 0.7) {
      st.a = 'ftl'
      st.b = tl.to
      st.mix = smooth(1.9, 2.4, u)
    }
    if (u >= 1.6 && tl.to === 'ftl') st.b = undefined
  } else {
    st.a = 'ftl'
  }
  return u >= BASE_JUMP_S ? finishTimeline(s, tl.to) : st
}

function stateAtRaw(s: MainState, dt: number): RenderState {
  s.adaptEV *= Math.exp(-dt / ADAPT_TAU)
  const st: RenderState = {
    time: s.simTime,
    dt,
    a: s.scene,
    mix: 0,
    flash: 0,
    velocity: s.scene === 'ftl' ? s.manualVel : 0,
    fovDeg: 70 + 25 * (s.scene === 'ftl' ? s.manualVel : 0),
    scroll: s.scroll,
    adaptEV: s.adaptEV,
    starK: s.starK,
    pulsar: s.store.get().pulsar,
    sunset: s.sunsetOn,
    sunsetOffDeg: s.sunsetOffDeg,
  }
  const tl = s.tl
  if (!tl) return st
  const u = s.frozenU ?? (performance.now() - tl.t0) / 1000
  if (tl.kind === 'fade') return applyFade(s, st, tl, u)
  return applyFtlJump(s, st, tl, u)
}

function stateAt(s: MainState, dt: number): RenderState {
  const st = stateAtRaw(s, dt)
  if (s.transitOn) {
    st.time = s.transitTime
    st.camTime = s.transitCamTime
  }
  return st
}

function stillState(s: MainState): RenderState {
  return {
    time: s.transitOn ? s.transitTime : STILL_TIME[s.scene],
    dt: 0,
    a: s.scene,
    mix: 0,
    flash: 0,
    velocity: 0,
    fovDeg: 70,
    scroll: 3,
    starK: s.starK,
    pulsar: s.store.get().pulsar,
    sunset: s.sunsetOn,
    sunsetOffDeg: s.sunsetOffDeg,
    ...(s.transitOn ? { camTime: s.transitCamTime } : {}),
  }
}

function syncButtons(s: MainState) {
  for (const b of s.sceneBtns)
    b.setAttribute('aria-pressed', String(b.dataset.scene === s.scene && !s.tl))
  s.velInput.disabled = s.scene !== 'ftl' || !!s.tl || !s.R.sceneEnabled
  s.jumpBtn.disabled = !!s.tl
  s.velInput.value = String(s.scene === 'ftl' ? s.manualVel : 0)
}

function renderStillOnce(s: MainState) {
  if (!s.renderer || !s.R.sceneEnabled) return
  const r = s.renderer
  vgpu.frame(s.gpu, (f) => r.render(f, s.surface, s.stillState()))
  s.afterFrame()
}

function showPoster(s: MainState) {
  s.poster.src = POSTERS[`../posters/${s.scene}.webp`] ?? ''
  s.poster.alt = POSTER_ALT[s.scene]
}

function changeScene(s: MainState, to: SceneId) {
  if (s.tl || to === s.scene) return
  if (!s.R.sceneEnabled) {
    // 3D off: swap the baked poster.
    s.scene = to
    s.syncButtons()
    s.showPoster()
    return
  }
  if (s.isReduced()) {
    // Reduced motion: CSS crossfade of the canvas, then one still frame.
    s.canvas.classList.add('fade')
    window.setTimeout(() => {
      s.scene = to
      s.syncButtons()
      s.renderStillOnce()
      s.canvas.classList.remove('fade')
    }, 420)
    return
  }
  s.adaptTo(s.scene, to)
  s.tl = { kind: 'fade', t0: performance.now(), from: s.scene, to }
  s.syncButtons()
}

function startJump(s: MainState) {
  if (s.tl) return
  const to: SceneId = s.scene === 'ftl' ? 'ftl' : s.scene === 'sol' ? 'pulsar' : 'sol'
  // "Saltar los viajes" (and reduced motion): no FTL, plain crossfade.
  if (!s.R.sceneEnabled || s.R.skipTravel) {
    s.changeScene(s.scene === 'ftl' ? 'sol' : to)
    return
  }
  s.tl = { kind: 'ftl', t0: performance.now(), from: s.scene, to }
  window.setTimeout(() => s.adaptTo('ftl', to), 1900)
  s.syncButtons()
}

export function installScene(s: MainState) {
  s.isReduced = () => isReduced(s)
  s.resolve = () => resolve(s)
  s.adaptTo = (from, to) => adaptTo(s, from, to)
  s.stateAt = (dt) => stateAt(s, dt)
  s.stillState = () => stillState(s)
  s.syncButtons = () => syncButtons(s)
  s.renderStillOnce = () => renderStillOnce(s)
  s.showPoster = () => showPoster(s)
  s.changeScene = (to) => changeScene(s, to)
  s.startJump = () => startJump(s)
}
