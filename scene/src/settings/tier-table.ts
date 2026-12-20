// Quality tier table: GPU/visual parameters per tier, used by the resolver and auto-quality.
import type { SkyMapTier, Tier } from './tiers'

export const GLOW_MIN = 0
export const GLOW_MAX = 150

interface TierParams {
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
