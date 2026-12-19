// Maps settings (+ system preferences + the effective quality tier) to the
// parameters the renderer and the UI shell consume. Pure functions only.

import {
  BASE_ARC_PER_LOOP,
  BASE_CME,
  BASE_FTL,
  clamp,
  FTL_OFF_SCALE,
  GLOW_MAX,
  GLOW_MIN,
  MAX_BLOOM_MIPS,
  TIER_TABLE,
  type RenderConfig,
  type Settings,
  type SystemPrefs,
  type Tier,
} from './schema'

export interface EffectiveEffects {
  glow: number
  haze: boolean
  particles: boolean
}

export interface Resolved {
  tier: Tier // tier actually in use (auto resolved)
  auto: boolean
  motion: 'full' | 'reduced'
  skipTravel: boolean // jumps become crossfades
  sceneEnabled: boolean // render the live 3D scene
  sceneBlockedReason: 'no-webgpu' | null
  effects: EffectiveEffects
  sound: { enabled: boolean; volume: number }
  render: RenderConfig
}

export function effectiveEffects(settings: Settings, tier: Tier): EffectiveEffects {
  const t = TIER_TABLE[tier]
  const e = settings.effects
  return {
    glow: clamp(e.glow ?? t.glow, GLOW_MIN, GLOW_MAX),
    haze: e.haze ?? t.haze,
    particles: e.particles ?? t.particles,
  }
}

export function renderConfigFor(
  tier: Tier,
  fx?: Partial<EffectiveEffects>,
  exposure = 1,
  motion = true,
): RenderConfig {
  const t = TIER_TABLE[tier]
  const glow = clamp(fx?.glow ?? t.glow, GLOW_MIN, GLOW_MAX) / 100
  const haze = fx?.haze ?? t.haze
  const particles = fx?.particles ?? t.particles
  const scale = t.particleScale
  return {
    dprCap: t.dprCap,
    bloomMips: clamp(Math.round(t.bloomMips), 3, MAX_BLOOM_MIPS),
    bloomGain: glow,
    veilGain: glow,
    hazeStrength: haze ? 1 : 0,
    particles,
    arcPerLoop: Math.max(1, Math.round(BASE_ARC_PER_LOOP * scale)),
    cmeCount: Math.max(1, Math.round(BASE_CME * scale)),
    ftlStars: Math.max(1, Math.round(BASE_FTL * scale * (particles ? 1 : FTL_OFF_SCALE))),
    coronaSteps: t.coronaSteps,
    atmoViewSteps: t.atmoView,
    atmoLightSteps: t.atmoLight,
    exposure,
    fxaa: tier !== 'baja',
    ftlRing: tier !== 'baja',
    ftlBlurHalf: tier === 'baja',
    motion,
  }
}

// The art-directed look: used by the poster bake and as the renderer default.
export const ALTA_CONFIG: RenderConfig = renderConfigFor('alta')

export function resolveSettings(
  settings: Settings,
  system: SystemPrefs,
  autoTier: Tier,
  exposure = 1,
): Resolved {
  const auto = settings.quality === 'auto'
  const tier: Tier = settings.quality === 'auto' ? autoTier : settings.quality
  const motion =
    settings.motion.mode === 'system'
      ? system.reducedMotion
        ? 'reduced'
        : 'full'
      : settings.motion.mode
  const effects = effectiveEffects(settings, tier)
  const blocked = !system.webgpu
  return {
    tier,
    auto,
    motion,
    skipTravel: settings.motion.skipTravel || motion === 'reduced',
    sceneEnabled: settings.scene3d && !blocked,
    sceneBlockedReason: blocked ? 'no-webgpu' : null,
    effects,
    sound: { enabled: settings.sound.enabled, volume: settings.sound.volume },
    render: renderConfigFor(tier, effects, exposure, motion === 'full'),
  }
}

// --- Initial tier for "Automática" -------------------------------------------

export interface AdapterHints {
  vendor?: string
  architecture?: string
  device?: string
  description?: string
  isFallback?: boolean
  maxTextureDimension2D?: number
  maxStorageBufferBindingSize?: number
  coarsePointer?: boolean
  deviceMemory?: number // GB, when the browser exposes it
  cores?: number
}

const has = (s: string | undefined, re: RegExp) => !!s && re.test(s.toLowerCase())

// Conservative starting point. It is also the ceiling for automatic upgrades,
// so "Automática" never goes above what the adapter looks capable of.
export function pickInitialTier(h: AdapterHints): Tier {
  if (h.isFallback) return 'baja'
  const text = `${h.vendor ?? ''} ${h.architecture ?? ''} ${h.device ?? ''} ${h.description ?? ''}`
  const mobileGpu = has(text, /adreno|mali|powervr|immortalis|videocore|xclipse/)
  const lowTex = (h.maxTextureDimension2D ?? 8192) < 8192
  if (mobileGpu || lowTex) return h.coarsePointer ? 'baja' : 'media'
  if (h.coarsePointer) return (h.deviceMemory ?? 4) >= 8 && has(text, /apple/) ? 'media' : 'baja'
  const intel = has(text, /intel/)
  if (intel) return has(text, /\barc\b|xe-hpg|alchemist|battlemage|xe2/) ? 'alta' : 'media'
  if (has(text, /nvidia|geforce|rtx|gtx|amd|radeon|rdna|apple|metal/)) {
    // Old integrated parts report small storage-buffer limits.
    if ((h.maxStorageBufferBindingSize ?? Infinity) < 256 * 1024 * 1024) return 'media'
    return 'alta'
  }
  if ((h.deviceMemory ?? 8) <= 2 || (h.cores ?? 8) <= 2) return 'baja'
  return 'media'
}
