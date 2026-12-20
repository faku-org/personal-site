// Panel, input listeners, debug readout and test hooks of the standalone debug page.
import { findMoonTransit, SCENES, type SceneId } from './renderer'
import { createSettingsPanel } from './ui/settings-panel'
import { DEBUG, type MainState } from './main-state'

const ORDER: SceneId[] = SCENES

function createPanel(s: MainState) {
  return createSettingsPanel({
    store: s.store,
    resolved: () => s.R,
    opener: document.querySelector('#open-settings') as HTMLElement,
    host: document.body,
    inertTargets: [s.hud],
    debug: DEBUG
      ? {
          getExposureEv: () => s.exposureEv,
          setExposureEv: (ev) => {
            s.exposureEv = ev
            s.applyState()
          },
        }
      : undefined,
  })
}

function onArrowKeys(s: MainState, e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  if (s.panel?.isOpen() || (e.target as HTMLElement)?.tagName === 'INPUT') return
  const i = ORDER.indexOf(s.tl ? s.tl.to : s.scene)
  s.changeScene(ORDER[(i + (e.key === 'ArrowRight' ? 1 : ORDER.length - 1)) % ORDER.length]!)
}

function setupInputs(s: MainState) {
  s.store.subscribe(() => s.applyState())
  for (const b of s.sceneBtns)
    b.addEventListener('click', () => s.changeScene(b.dataset.scene as SceneId))
  s.jumpBtn.addEventListener('click', () => s.startJump())
  s.velInput.addEventListener('input', () => {
    s.manualVel = Number(s.velInput.value)
  })
  window.addEventListener('keydown', (e) => onArrowKeys(s, e))
  document.addEventListener('visibilitychange', () =>
    document.hidden ? s.stopLoop() : s.startLoop(),
  )
}

function debugStatus(s: MainState) {
  const st = s.stats()
  const gpuTxt = st.gpuMs >= 0 ? ` · GPU ${st.gpuMs.toFixed(2)} ms` : ''
  if (!s.R.sceneEnabled) return 'escena 3D desactivada'
  if (s.isReduced()) return 'movimiento reducido: cuadro fijo'
  return `${s.R.tier}${s.R.auto ? ' (auto)' : ''} · ${st.fps.toFixed(0)} fps · ${st.ms.toFixed(1)} ms${gpuTxt} · ${st.size[0]}x${st.size[1]}`
}

function setupDebugStats(s: MainState) {
  s.statsEl.hidden = !DEBUG
  if (!DEBUG) return
  window.setInterval(() => {
    s.statsEl.value = debugStatus(s)
  }, 250)
}

function spikeSunset(s: MainState, body: string | null, offDeg?: number) {
  if (!body) {
    s.sunsetOn = false
    s.sunsetOffDeg = undefined
    return
  }
  const id = (body === 'earth' ? 'tierra' : body) as SceneId
  if (id !== s.scene) s.changeScene(id)
  s.sunsetOn = true
  s.sunsetOffDeg = offDeg
}

function spikeTransit(s: MainState, moonIndex: number | null) {
  if (moonIndex === null) {
    s.transitOn = false
    return
  }
  const t = findMoonTransit(moonIndex)
  s.transitOn = true
  s.transitTime = t.time
  s.transitCamTime = t.camTime
  s.simTime = t.time
  if (s.scene !== 'jupiter') s.changeScene('jupiter')
}

function spikeStarK(s: MainState, k: number) {
  s.starK = k
  s.store.update({ pulsar: { tempK: k } })
}

function createSpike(s: MainState) {
  return {
    get ready() {
      return s.ready || !s.R.sceneEnabled
    },
    setScene: (to: SceneId) => s.changeScene(to),
    jump: () => s.startJump(),
    stats: () => s.stats(),
    setVelocity: (v: number) => {
      s.manualVel = v
    },
    setStarK: (k: number) => spikeStarK(s, k),
    setTime: (t: number) => {
      s.simTime = t
    },
    erupt: () => s.renderer?.triggerEruption(),
    freezeTransition: (u?: number) => {
      s.frozenU = u
    },
    // sunset('tierra' | 'marte' | 'jupiter' | 'saturno' | 'neptuno' | 'earth', offDeg?):
    // switch to that body and put the camera so the Sun sits right behind its limb
    // (offDeg = how far inside the geometric limb the Sun centre is). sunset(null) restores.
    sunset: (body: string | null, offDeg?: number) => spikeSunset(s, body, offDeg),
    // transit(moonIndex 0..3): freeze time + camera with that Galilean moon's
    // shadow on Jupiter's disc; transit(null) restores the live loop.
    transit: (moonIndex: number | null) => spikeTransit(s, moonIndex),
    // Screen-space geometry of the framed body (CSS px, relative to the canvas).
    bodyScreen: () => s.renderer?.getBodyScreen() ?? null,
    store: s.store,
    resolved: () => s.R,
    autoState: () => s.autoState,
    initialTier: () => s.initialTier,
  }
}

export function bootstrap(s: MainState) {
  s.panel = createPanel(s)
  setupInputs(s)
  setupDebugStats(s)
  Object.assign(window, { __spike: createSpike(s) })
  s.syncButtons()
  s.applyState()
}
