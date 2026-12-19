// Settings schema: types, defaults and the quality tier table.
// Framework-free and DOM-free on purpose: the store, the resolver and the
// renderer only exchange plain data, so this folder ports as-is to the site.

export const SETTINGS_VERSION = 1

export type Tier = 'baja' | 'media' | 'alta' | 'ultra'
export type QualityChoice = 'auto' | Tier
export const TIERS: readonly Tier[] = ['baja', 'media', 'alta', 'ultra']
export const QUALITY_CHOICES: readonly QualityChoice[] = ['auto', ...TIERS]

export type MotionMode = 'system' | 'full' | 'reduced'
export const MOTION_MODES: readonly MotionMode[] = ['system', 'full', 'reduced']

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
  sound: { enabled: boolean; volume: number } // volume 0..100 (no audio engine yet)
  scene3d: boolean // false -> baked poster, render loop stopped
}

export const PULSAR_DEFAULTS: Readonly<PulsarSettings> = Object.freeze({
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

export const GLOW_MIN = 0
export const GLOW_MAX = 150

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

// Particle budgets at "scale 1". Buffers are allocated once for MAX_PARTICLE_SCALE.
export const BASE_ARC_PER_LOOP = 2400
export const BASE_CME = 40000
export const BASE_FTL = 10000
export const MAX_PARTICLE_SCALE = 1.5
export const MAX_BLOOM_MIPS = 8
export const FTL_OFF_SCALE = 0.15 // keeps the FTL tunnel readable with particles off

export type SkyMapTier = 'none' | '4k' | '8k'

export interface TierParams {
  label: string
  dprCap: number
  bloomMips: number
  glow: number // default Resplandor, percent
  haze: boolean
  particles: boolean
  particleScale: number // x BASE_* for arcs, CME and FTL stars
  coronaSteps: number
  atmoView: number
  atmoLight: number
  skyMap: SkyMapTier // real sky map: none = procedural only, 4k / 8k WebP
  cost: number // relative GPU cost, used only by the auto-quality headroom estimate
}

// "alta" reproduces the art-directed look exactly (it is what the poster bake uses).
export const TIER_TABLE: Readonly<Record<Tier, TierParams>> = {
  baja: {
    label: 'Baja',
    dprCap: 1,
    bloomMips: 5,
    glow: 100,
    haze: false,
    particles: true,
    particleScale: 0.25,
    coronaSteps: 8,
    atmoView: 8,
    atmoLight: 3,
    skyMap: 'none',
    cost: 0.25,
  },
  media: {
    label: 'Media',
    dprCap: 1.5,
    bloomMips: 6,
    glow: 100,
    haze: true,
    particles: true,
    particleScale: 0.5,
    coronaSteps: 11,
    atmoView: 12,
    atmoLight: 4,
    skyMap: '4k',
    cost: 0.5,
  },
  alta: {
    label: 'Alta',
    dprCap: 2,
    bloomMips: 7,
    glow: 100,
    haze: true,
    particles: true,
    particleScale: 1,
    coronaSteps: 14,
    atmoView: 16,
    atmoLight: 6,
    skyMap: '8k',
    cost: 1,
  },
  ultra: {
    label: 'Ultra',
    dprCap: 2,
    bloomMips: 8,
    glow: 100,
    haze: true,
    particles: true,
    particleScale: 1.5,
    coronaSteps: 20,
    atmoView: 24,
    atmoLight: 8,
    skyMap: '8k',
    cost: 1.4,
  },
}

export const isTier = (v: unknown): v is Tier =>
  typeof v === 'string' && (TIERS as readonly string[]).includes(v)
export const isQuality = (v: unknown): v is QualityChoice =>
  typeof v === 'string' && (QUALITY_CHOICES as readonly string[]).includes(v)
export const isMotionMode = (v: unknown): v is MotionMode =>
  typeof v === 'string' && (MOTION_MODES as readonly string[]).includes(v)

export const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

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
