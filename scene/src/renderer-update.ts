// Per-frame uniform updates of every scene pipeline.
import { BASE_CME } from './settings/schema'
import { PLANET_BODY } from './camera-scenes'
import { PULSAR_THETA_E } from './renderer-const'
import { LOOK, PLANET_SPIN, PLANET_SPIN0, PLANET_TILT, SUN_DIR, mapLook } from './renderer-look'
import type { V3 } from './renderer-math'
import { SPIN_RATE, armFlare, eruptAt, refreshLoops } from './renderer-sun'
import { PULSAR_DEFAULT_STATE, PULSAR_K, type RenderState, type SceneId } from './renderer-types'
import type { RendererState } from './renderer-state'

export type Cam = {
  pos: V3
  fwd: V3
  right: V3
  up: V3
}

interface SunCtx {
  s: RendererState
  st: RenderState
  aspect: number
  cam: Cam
  cme: ReturnType<typeof eruptAt>
  lx: number
  ly: number
  tanHalf: number
  spin: number
}

interface PulsarCtx {
  s: RendererState
  st: RenderState
  aspect: number
  tanHalf: number
  cam: Cam
  lx: number
  ly: number
  omega: V3
  phase: number
}

function setSunEffect(c: SunCtx) {
  const { s, st, aspect, cam, cme, lx, ly, tanHalf, spin } = c
  s.sunFx.set({
    params: {
      time: st.time,
      aspect,
      tanHalf,
      dist: Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]),
      spin,
      flash: cme.flash,
      white: 6500,
      radiance: 9,
      flashDir: [cme.dir[0], cme.dir[1], cme.dir[2], 0],
      quality: [s.cfg.coronaSteps, 0, 0, 0],
      camPos: [...cam.pos, 0],
      camRight: [...cam.right, 0],
      camUp: [...cam.up, 0],
      camFwd: [...cam.fwd, 0],
      lens: [lx, ly, 0, 0],
      layer: 0,
    },
  })
}

/** Where the Sun's magnetic loops and plasma are drawn from: the scene camera or a map tile's. */
export interface SunPlasmaView {
  aspect: number
  tanHalf: number
  cam: Cam
  lx: number
  ly: number
  /** Radiance gain against the scene's (the tile's look ratio). */
  gain: number
}

/** Loops and plasma sprites of the Sun for one camera (the Sun scene, or the focused map tile). */
export function setSunPlasma(s: RendererState, st: RenderState, v: SunPlasmaView) {
  const { aspect, tanHalf, cam, lx, ly, gain } = v
  const cme = eruptAt(st.time)
  const spin = st.time * SPIN_RATE
  s.sunLoops.set({
    params: {
      time: st.time,
      spin,
      aspect,
      tanHalf,
      radiance: 9 * gain,
      white: 6500,
      pad0: 0,
      pad1: 0,
      erupt: [cme.start, cme.eject ? 1 : 0, cme.seed, 1],
      camPos: [...cam.pos, 0],
      camRight: [...cam.right, 0],
      camUp: [...cam.up, 0],
      camFwd: [...cam.fwd, 0],
      lens: [lx, ly, 0, 0],
    },
  })
  s.sunParticles.set({
    view: {
      aspect,
      tanHalf,
      gain,
      camPos: [...cam.pos, 0],
      camRight: [...cam.right, 0],
      camUp: [...cam.up, 0],
      camFwd: [...cam.fwd, 0],
      lens: [lx, ly, 0, 0],
    },
  })
}

/** The plasma simulation step and the loops it grows from: camera-independent. */
export function prepareSunSim(s: RendererState, st: RenderState) {
  const cme = eruptAt(st.time)
  refreshLoops(s.sun, st.time)
  // Arm the flare loops at the next eruption site a few seconds ahead so
  // the eruption is visibly caused by a mature loop rooted there.
  armFlare(s.sun, st.time)
  // Fewer particles keep the same energy: each one is brighter and a bit larger.
  const cmeGain = BASE_CME / s.cfg.cmeCount
  s.sunSim.set({
    params: {
      time: st.time,
      spin: st.time * SPIN_RATE,
      cmeStart: cme.eject ? cme.start + 1.1 : -1000,
      cmeDur: 11,
      loopParticles: 0,
      count: s.cfg.cmeCount,
      perLoop: 1,
      cmeDir: [cme.dir[0], cme.dir[1], cme.dir[2], cme.flash],
      gains: [1, cmeGain, 1, cmeGain ** 0.25],
      erupt: [cme.start, cme.eject ? 1 : 0, cme.seed, 1],
    },
  })
}

function updateSun(s: RendererState, st: RenderState, aspect: number) {
  const { lx, ly } = s.cameras.lensOf(st)
  const tanHalf = s.cameras.sceneTanHalf('sol', st)
  const cam = s.cameras.sunCamFor(st)
  const cme = eruptAt(st.time)
  const spin = st.time * SPIN_RATE
  prepareSunSim(s, st)
  setSunEffect({ s, st, aspect, cam, cme, lx, ly, tanHalf, spin })
  setSunPlasma(s, st, { aspect, tanHalf, cam, lx, ly, gain: 1 })
}

function setPulsarFx(c: PulsarCtx) {
  const { s, st, aspect, tanHalf, cam, lx, ly, omega, phase } = c
  const ps = st.pulsar ?? PULSAR_DEFAULT_STATE
  s.pulsarFx.set({
    params: {
      time: st.time,
      aspect,
      tanHalf,
      dist: 18,
      phase,
      incl: 0.9,
      compactness: 0.42,
      thetaE: PULSAR_THETA_E * Math.sqrt(s.cfg.hazeStrength),
      beamCore: 0.035,
      beamHalo: 0.16,
      beamLen: 12,
      radiance: 6,
      omega: [omega[0], omega[1], omega[2], 0],
      temp: st.pulsar ? ps.tempK : (st.starK ?? PULSAR_K),
      diskI: (ps.diskIntensity / 100) * 1.5,
      diskOn: ps.disk ? 1 : 0,
      pad2: 0,
      camPos: [...cam.pos, 0],
      camRight: [...cam.right, 0],
      camUp: [...cam.up, 0],
      camFwd: [...cam.fwd, 0],
      lens: [lx, ly, 0, 0],
      layer: 0,
    },
  })
}

function setPulsarLines(c: PulsarCtx) {
  const { s, st, aspect, tanHalf, cam, lx, ly, omega, phase } = c
  s.pulsarLines.set({
    params: {
      time: st.time,
      aspect,
      tanHalf,
      dist: Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]),
      phase,
      incl: 0.9,
      thetaE: PULSAR_THETA_E * Math.sqrt(s.cfg.hazeStrength),
      widthPx: 0.9,
      resolution: [s.size[0], s.size[1]],
      radiance: 6,
      pad1: 0,
      omega: [omega[0], omega[1], omega[2], 0],
      camPos: [...cam.pos, 0],
      camRight: [...cam.right, 0],
      camUp: [...cam.up, 0],
      camFwd: [...cam.fwd, 0],
      lens: [lx, ly, 0, 0],
    },
  })
}

function updatePulsar(s: RendererState, st: RenderState, aspect: number) {
  const { lx, ly } = s.cameras.lensOf(st)
  const tanHalf = s.cameras.sceneTanHalf('pulsar', st)
  const cam = s.cameras.pulsarCamFor(st)
  const ps = st.pulsar ?? PULSAR_DEFAULT_STATE
  // Spin axis from user tilts: tilt about camera X, then about world Y.
  const txr = (ps.axisTiltX * Math.PI) / 180
  const tyr = (ps.axisTiltY * Math.PI) / 180
  const vAfterX: V3 = [0, Math.cos(txr), Math.sin(txr)]
  const cy = Math.cos(tyr)
  const sy = Math.sin(tyr)
  const omega: V3 = [
    cy * vAfterX[0] + sy * vAfterX[2],
    vAfterX[1],
    -sy * vAfterX[0] + cy * vAfterX[2],
  ]
  const phase = (st.time * Math.PI * 2) / Math.max(ps.spinPeriod, 0.05)
  const ctx: PulsarCtx = { s, st, aspect, tanHalf, cam, lx, ly, omega, phase }
  setPulsarFx(ctx)
  setPulsarLines(ctx)
}

function updatePlanets(s: RendererState, st: RenderState, id: SceneId, aspect: number) {
  const body = PLANET_BODY[id]!
  const ct = st.camTime ?? st.time
  const { lx, ly } = s.cameras.lensOf(st)
  const cam = s.cameras.planetCamFor(st, body, id)
  s.planetsFx.set({
    params: {
      time: st.time,
      aspect,
      tanHalf: s.cameras.sceneTanHalf(id, st),
      body,
      radiance: 2.0,
      spin: ct * PLANET_SPIN[body]! + (PLANET_SPIN0[body] ?? 0),
      tilt: PLANET_TILT[body]!,
      refr: s.cfg.hazeStrength,
      sunDir: [...SUN_DIR, 0],
      camPos: [...cam.pos, 0],
      camRight: [...cam.right, 0],
      camUp: [...cam.up, 0],
      camFwd: [...cam.fwd, 0],
      quality: [s.cfg.atmoViewSteps, s.cfg.atmoLightSteps, 0, 0],
      lens: [lx, ly, 0, 0],
      layer: 0,
    },
  })
}

function updateMap(s: RendererState, st: RenderState, aspect: number) {
  const m = st.map
  const cam = m?.cam
  const w = m?.w ?? s.size[0]
  const h = m?.h ?? s.size[1]
  // The sky and the orbits keep the map's brightness while the composite's exposure follows the
  // body in view.
  const gain = LOOK.map.exposure / mapLook(m?.focus).exposure
  // Galaxy lens: a little wider than the body scenes' field (53 degrees vertical in landscape,
  // they use 34-40), so the band reads at a distance behind the system; on a portrait screen the
  // width keeps a field like that, so the stars do not swell on a phone.
  const skyTan = Math.min(Math.max(0.5, 0.42 / aspect), 1)
  const iso = 2 / Math.max(h, 1)
  s.mapFx.set({
    params: {
      time: st.time,
      aspect,
      selected: m?.selected ?? 0,
      highlight: m?.highlight ?? -1,
      moon: m?.moon ?? 1,
      px: iso,
      skyTan,
      panSky: 0,
      camRight: [...(cam?.rowX ?? [1, 0, 0]), 0],
      camUp: [...(cam?.rowY ?? [0, 1, 0]), 0],
      camFwd: [...(cam?.rowZ ?? [0, 0, -1]), 0],
      pc: [
        cam ? (cam.cx - w / 2) * iso : 0,
        cam ? (h / 2 - cam.cy) * iso : 0,
        gain,
        1 - (m?.focus?.w ?? 0),
      ],
    },
  })
  if (m && m.data !== s.mapData) {
    s.mapBuf.write(m.data)
    s.mapData = m.data
  }
  if (m && m.orbits !== s.mapOrbitData) {
    s.mapOrbitBuf.write(m.orbits)
    s.mapOrbitData = m.orbits
  }
  s.mapOrbits.set({
    params: {
      time: st.time,
      selected: m?.selected ?? 0,
      highlight: m?.highlight ?? -1,
      moon: m?.moon ?? 1,
      focal: cam?.focal ?? 1,
      w,
      h,
      dist: cam?.dist ?? 1,
      cx: cam?.cx ?? w / 2,
      cy: cam?.cy ?? h / 2,
      // A body's own orbit does not cross it in a close view.
      fade: 1 - (m?.focus?.w ?? 0),
      gain,
      camPos: [...(cam?.pos ?? [0, 0, 0]), 0],
      right: [...(cam?.rowX ?? [1, 0, 0]), 0],
      up: [...(cam?.rowY ?? [0, 1, 0]), 0],
      fwd: [...(cam?.rowZ ?? [0, 0, -1]), 0],
    },
  })
  if (m?.focus?.id === 'sol') prepareSunSim(s, st)
}

function updateEarth(s: RendererState, st: RenderState, aspect: number) {
  const c = s.cameras.earthCamFor(st)
  const { lx, ly } = s.cameras.lensOf(st)
  s.earthFx.set({
    params: {
      time: st.time,
      aspect,
      tanHalf: s.cameras.sceneTanHalf('tierra', st),
      sunE: 3.2,
      spin: c.spin0 + st.time * 0.004,
      cloudDrift: st.time * 0.0015,
      cityGain: 0.35,
      starGain: 0.28,
      camPos: [...c.pos, 0],
      camRight: [...c.right, 0],
      camUp: [...c.up, 0],
      camFwd: [...c.fwd, 0],
      sunDir: [...c.sun, 0],
      north: [...c.north, 0],
      prime: [...c.prime, 0],
      quality: [s.cfg.atmoViewSteps, s.cfg.atmoLightSteps, s.cfg.hazeStrength, 0],
      lens: [lx, ly, 0, 0],
      layer: 0,
    },
  })
}

function updateFtl(s: RendererState, st: RenderState, aspect: number) {
  const { lx, ly } = s.cameras.lensOf(st)
  const tanHalf = Math.tan((st.fovDeg * Math.PI) / 360)
  const cam = s.cameras.ftlCamFor(st)
  const basis = {
    camRight: [...cam.right, 0],
    camUp: [...cam.up, 0],
    camFwd: [...cam.fwd, 0],
    // lens.z = Distorsion strength: 0 turns off aberration/Doppler.
    lens: [lx, ly, s.cfg.hazeStrength, 0] as [number, number, number, number],
  }
  s.ftlBg.set({
    params: { aspect, tanHalf, velocity: st.velocity, scroll: st.scroll, ...basis },
  })
  s.ftlStars.set({
    view: { aspect, tanHalf, velocity: st.velocity, pad: s.cfg.hazeStrength, ...basis },
  })
  s.ftlSim.set({
    params: {
      dt: st.dt,
      velocity: st.velocity,
      count: s.cfg.ftlStars,
      frameIndex: s.frameIndex++,
    },
  })
}

export function updateScene(s: RendererState, id: SceneId, st: RenderState) {
  const aspect = s.size[0] / s.size[1]
  if (id === 'sol') {
    updateSun(s, st, aspect)
    return
  }
  if (id === 'pulsar') {
    updatePulsar(s, st, aspect)
    return
  }
  if (PLANET_BODY[id] !== undefined) {
    updatePlanets(s, st, id, aspect)
    return
  }
  if (id === 'map') {
    updateMap(s, st, aspect)
    return
  }
  if (id === 'tierra') {
    updateEarth(s, st, aspect)
    return
  }
  updateFtl(s, st, aspect)
}
