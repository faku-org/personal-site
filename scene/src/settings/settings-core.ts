// Settings types, defaults and cloning. Framework-free and DOM-free on purpose: the store, the
// resolver and the renderer only exchange plain data, so this folder ports as-is to the site.

import type { MotionMode, QualityChoice } from './tiers'

export const SETTINGS_VERSION = 1

export interface PulsarSettings {
  tempK: number // surface temperature 3000..60000 K (blackbody)
  axisTiltX: number // spin-axis tilt about camera X, degrees -90..90
  axisTiltY: number // spin-axis tilt about world Y, degrees -90..90
  spinPeriod: number // rotation period, seconds 0.2..4
  disk: boolean // accretion disk on/off
  diskIntensity: number // 0..100 %
}

export interface Settings {
  quality: QualityChoice
  pulsar: PulsarSettings
  effects: {
    glow: number | null // percent 0..150; null = follow the tier
    haze: boolean | null // heat distortion; null = follow the tier
    particles: boolean | null // plasma / star particles; null = follow the tier
  }
  motion: { mode: MotionMode; skipTravel: boolean }
  sound: { enabled: boolean; volume: number } // volume 0..100
  scene3d: boolean // false -> baked poster, render loop stopped
}

const PULSAR_DEFAULTS: Readonly<PulsarSettings> = Object.freeze({
  tempK: 54000,
  axisTiltX: 20,
  axisTiltY: 18,
  spinPeriod: 1.25,
  disk: true,
  diskIntensity: 40,
})

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  quality: 'auto',
  pulsar: PULSAR_DEFAULTS,
  effects: Object.freeze({ glow: null, haze: null, particles: null }),
  motion: Object.freeze({ mode: 'system', skipTravel: false }),
  sound: Object.freeze({ enabled: false, volume: 60 }),
  scene3d: true,
}) as Settings

// What the OS / browser says, independent of the user's stored choices.
export interface SystemPrefs {
  reducedMotion: boolean
  webgpu: boolean
}

// --- Renderer-facing configuration -----------------------------------------

// Everything the renderer reads instead of hard-coded constants.
export interface RenderConfig {
  dprCap: number // surface pixel-ratio cap
  bloomMips: number // levels of the bloom pyramid (3..MAX_BLOOM_MIPS)
  bloomGain: number // multiplier on the per-scene bloom mix
  veilGain: number // multiplier on the veiling glare + starburst
  hazeStrength: number // multiplier on the heat-haze refraction (0 = off)
  particles: boolean // false -> no plasma; FTL stars drop to FTL_OFF_SCALE
  arcPerLoop: number // prominence-loop particles per loop
  cmeCount: number // CME particles
  ftlStars: number // FTL streak stars
  coronaSteps: number // corona raymarch steps
  atmoViewSteps: number // atmosphere view-ray steps
  atmoLightSteps: number // atmosphere sun-ray steps per view step
  exposure: number // global exposure multiplier (1 = art-directed)
  fxaa: boolean // post-AA pass after tonemap/composite (on at Media and above)
  ftlRing: boolean // FTL warp-bubble lens ring (off on Baja)
  ftlBlurHalf: boolean // FTL edge blur rendered at half resolution (Baja)
  motion: boolean // full motion allowed; false -> no FTL edge blur / ring
}

export function cloneSettings(s: Settings): Settings {
  return {
    quality: s.quality,
    pulsar: { ...s.pulsar },
    effects: { ...s.effects },
    motion: { ...s.motion },
    sound: { ...s.sound },
    scene3d: s.scene3d,
  }
}
