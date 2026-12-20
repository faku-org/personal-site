// Effect, draw and compute pipelines of the renderer.
import { BASE_ARC_PER_LOOP, BASE_CME, MAX_BLOOM_MIPS, MAX_PARTICLE_SCALE } from './settings/schema'
import { SUN } from './camera-scenes'
import { FTL_EDGE_START, FTL_STARS } from './renderer-const'
import type { RendererState } from './renderer-state'

const PREMUL = { color: { src: 'one', dst: 'one' }, alpha: { src: 'one', dst: 'one' } } as const
// Map body tiles: premultiplied-over blending (color = src + dst * (1 - src.a)).
const PREMUL_OVER = {
  color: { src: 'one', dst: 'one-minus-src-alpha' },
  alpha: { src: 'one', dst: 'one' },
} as const
export const ORBIT_SEGMENTS = 160
const LOOPS = 46
const MAX_SUN_PARTICLES =
  LOOPS * Math.ceil(BASE_ARC_PER_LOOP * MAX_PARTICLE_SCALE) +
  Math.ceil(BASE_CME * MAX_PARTICLE_SCALE)

function initSunPipelines(s: RendererState) {
  const { gpu, sh, cfg, sun } = s
  const { effect, compute, draw } = s.api
  s.sunFx = effect(gpu, sh.sun, {
    label: 'sun',
    set: { spotsBuf: sun.spotBuf, skyTex: s.skyTex, skySamp: s.skySamp },
  })
  s.sunSim = compute(gpu, sh.sunSim, {
    label: 'sun-sim',
    set: {
      params: {
        time: 0,
        spin: 0,
        cmeStart: -1000,
        cmeDur: 11,
        loopParticles: LOOPS * cfg.arcPerLoop,
        count: LOOPS * cfg.arcPerLoop + cfg.cmeCount,
        perLoop: cfg.arcPerLoop,
        white: 6500,
        cmeDir: [1, 0, 0, 0],
        gains: [1, 1, 1, 1],
        erupt: [-1000, 0, 0, 0],
      },
      loops: sun.loopBuf,
      particles: sun.particleBuf,
    },
  })
  s.sunLoops = draw(gpu, {
    shader: sh.sunLoops,
    vertices: 84 * 6,
    instances: LOOPS * 3,
    blend: PREMUL,
    label: 'sun-loops',
    set: {
      params: {
        time: 0,
        spin: 0,
        aspect: 1,
        tanHalf: 0.36,
        radiance: 9,
        white: 6500,
        pad0: 0,
        pad1: 0,
        erupt: [-1000, 0, 0, 1],
        camPos: [0, 0, SUN.dist, 0],
        camRight: [1, 0, 0, 0],
        camUp: [0, 1, 0, 0],
        camFwd: [0, 0, -1, 0],
        lens: [0, 0, 0, 0],
      },
      loops: sun.loopBuf,
    },
  })
  s.sunParticles = draw(gpu, {
    shader: sh.sunParticles,
    vertices: 6,
    instances: MAX_SUN_PARTICLES,
    blend: PREMUL,
    label: 'sun-particles',
    set: {
      view: {
        aspect: 1,
        tanHalf: 0.36,
        gain: 1,
        pad: 0,
        camPos: [0, 0, SUN.dist, 0],
        camRight: [1, 0, 0, 0],
        camUp: [0, 1, 0, 0],
        camFwd: [0, 0, -1, 0],
        lens: [0, 0, 0, 0],
      },
      particles: sun.particleBuf,
    },
  })
}

function initBodyPipelines(s: RendererState) {
  const { gpu, sh } = s
  const { effect, draw, storage } = s.api
  s.pulsarFx = effect(gpu, sh.pulsar, {
    label: 'pulsar',
    set: { skyTex: s.skyTex, skySamp: s.skySamp },
  })
  const SEGMENTS = 128
  const LINES = 2 * 7
  s.pulsarLines = draw(gpu, {
    shader: sh.pulsarLines,
    vertices: SEGMENTS * 6,
    instances: LINES,
    blend: PREMUL,
    label: 'pulsar-lines',
  })
  s.earthFx = effect(gpu, sh.earth, {
    label: 'earth',
    set: {
      samp: s.earthSamp,
      day: s.dayTex,
      ocean: s.oceanTex,
      clouds: s.cloudsTex,
      skyTex: s.skyTex,
      skySamp: s.skySamp,
    },
  })
  s.planetsFx = effect(gpu, sh.planets, {
    label: 'planets',
    set: {
      samp: s.earthSamp,
      ...s.planetTex,
      skyTex: s.skyTex,
      skySamp: s.skySamp,
      dayTex: s.dayTex,
      oceanTex: s.oceanTex,
      cloudsTex: s.cloudsTex,
    },
  })
  s.mapBuf = storage(gpu, 9 * 2 * 16, 'read')
  // The layout buffer only changes when the camera or size changes (the adapter caches it):
  // upload when the object changes.
  s.mapData = null
  s.mapFx = effect(gpu, sh.map, {
    label: 'map',
    set: { bodies: s.mapBuf },
  })
  s.mapOrbitBuf = storage(gpu, 9 * 8 * 4, 'read')
  s.mapOrbitData = null
  s.mapOrbits = draw(gpu, {
    shader: sh.orbits,
    vertices: ORBIT_SEGMENTS * 6,
    instances: 9,
    blend: PREMUL,
    label: 'map-orbits',
    set: {
      params: {
        time: 0,
        selected: 0,
        highlight: -1,
        moon: 0,
        focal: 1,
        w: 1,
        h: 1,
        dist: 1,
        cx: 0.5,
        cy: 0.5,
        fade: 1,
        gain: 1,
        camPos: [0, 0, 0, 0],
        right: [1, 0, 0, 0],
        up: [0, 1, 0, 0],
        fwd: [0, 0, -1, 0],
      },
      orbits: s.mapOrbitBuf,
    },
  })
  // Transparent layer variants of the body shaders for the system map: the same
  // shader sources with layer = 1 and premultiplied-over blending, drawn as
  // viewport-clipped tiles over the map background.
  s.sunMapFx = effect(gpu, sh.sun, {
    label: 'sun-map',
    blend: PREMUL_OVER,
    set: { spotsBuf: s.sun.spotBuf, skyTex: s.skyTex, skySamp: s.skySamp },
  })
  s.pulsarMapFx = effect(gpu, sh.pulsar, {
    label: 'pulsar-map',
    blend: PREMUL_OVER,
    set: { skyTex: s.skyTex, skySamp: s.skySamp },
  })
  s.earthMapFx = effect(gpu, sh.earth, {
    label: 'earth-map',
    blend: PREMUL_OVER,
    set: {
      samp: s.earthSamp,
      day: s.dayTex,
      ocean: s.oceanTex,
      clouds: s.cloudsTex,
      skyTex: s.skyTex,
      skySamp: s.skySamp,
    },
  })
  s.planetsMapFx = effect(gpu, sh.planets, {
    label: 'planets-map',
    blend: PREMUL_OVER,
    set: {
      samp: s.earthSamp,
      ...s.planetTex,
      skyTex: s.skyTex,
      skySamp: s.skySamp,
      dayTex: s.dayTex,
      oceanTex: s.oceanTex,
      cloudsTex: s.cloudsTex,
    },
  })
}

function initFtlPipelines(s: RendererState) {
  const { gpu, sh, cfg, sun } = s
  const { effect, compute, draw } = s.api
  s.ftlSim = compute(gpu, sh.ftlSim, {
    label: 'ftl-sim',
    set: { params: { dt: 0, velocity: 0, count: cfg.ftlStars, frameIndex: 0 }, stars: sun.ftlBuf },
  })
  s.ftlStars = draw(gpu, {
    shader: sh.ftlStars,
    vertices: 6,
    instances: FTL_STARS,
    blend: PREMUL,
    label: 'ftl-stars',
    set: {
      view: {
        aspect: 1,
        tanHalf: 0.6,
        velocity: 0,
        pad: 0,
        resolution: [1, 1],
        pad1: [0, 0],
        camRight: [1, 0, 0, 0],
        camUp: [0, 1, 0, 0],
        camFwd: [0, 0, -1, 0],
        lens: [0, 0, 0, 0],
      },
      stars: sun.ftlBuf,
    },
  })
  s.ftlBg = effect(gpu, sh.ftlBg, {
    label: 'ftl-bg',
    set: { skyTex: s.skyTex, skySamp: s.skySamp },
  })
}

function initHazePipelines(s: RendererState) {
  const { gpu, sh } = s
  const { effect } = s.api
  s.haze = effect(gpu, sh.haze, {
    label: 'haze',
    set: {
      samp: s.samp,
      params: {
        time: 0,
        aspect: 1,
        burst: 0,
        pad: 0,
        warpC: [0, 0, 0, 0],
        warpP: [0, 0, 0, 0],
      },
    },
  })
  s.ftlBlurH = effect(gpu, sh.ftlBlur, {
    label: 'ftl-blur-h',
    set: { samp: s.samp, params: { texel: [1, 1], dir: [1, 0] } },
  })
  s.ftlBlurV = effect(gpu, sh.ftlBlur, {
    label: 'ftl-blur-v',
    set: { samp: s.samp, params: { texel: [1, 1], dir: [0, 1] } },
  })
}

function initBloomPipelines(s: RendererState) {
  const { gpu, sh, levels } = s
  const { effect } = s.api
  s.downs = Array.from({ length: MAX_BLOOM_MIPS }, (_, i) =>
    effect(gpu, sh.bloomDown, {
      label: `bloom-down-${i}`,
      set: { samp: s.samp, params: { texel: [1, 1], karis: i === 0 ? 1 : 0, pad: 0 } },
    }),
  )
  s.ups = Array.from({ length: MAX_BLOOM_MIPS - 1 }, (_, i) =>
    effect(gpu, sh.bloomUp, {
      label: `bloom-up-${i}`,
      set: { samp: s.samp, params: { texel: [1, 1], radius: 1, weight: 1 } },
    }),
  )
  s.blend = effect(gpu, sh.blend, { label: 'blend', set: { samp: s.samp, blend: { t: 0 } } })
  s.composite = effect(gpu, sh.composite, {
    label: 'composite',
    set: {
      samp: s.samp,
      params: {
        aspect: 1,
        bloom: 0,
        exposure: 1,
        flash: 0,
        edgeBlur: 0,
        edgeStart: FTL_EDGE_START,
        time: 0,
        pad: 0,
        glare: [0.5, 0.5, 0, 0],
        glareTint: [1, 1, 1, 0.2],
        tonemap: 0,
        saturation: 1,
        bloomNorm: 1 / levels,
        veilR: 0.04,
      },
    },
  })
  s.fxaa = effect(gpu, sh.fxaa, {
    label: 'fxaa',
    set: { samp: s.samp, params: { texel: [1, 1], threshold: 0.0312, pad: 0 } },
  })
}

export function initPipelines(s: RendererState) {
  initSunPipelines(s)
  initBodyPipelines(s)
  initFtlPipelines(s)
  initHazePipelines(s)
  initBloomPipelines(s)
}
