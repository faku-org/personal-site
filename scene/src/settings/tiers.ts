// Quality tiers and mode lists. Framework-free and DOM-free.

export type Tier = 'baja' | 'media' | 'alta' | 'ultra'
export type QualityChoice = 'auto' | Tier
export const TIERS: readonly Tier[] = ['baja', 'media', 'alta', 'ultra']
export const QUALITY_CHOICES: readonly QualityChoice[] = ['auto', ...TIERS]

export type MotionMode = 'system' | 'full' | 'reduced'
export const MOTION_MODES: readonly MotionMode[] = ['system', 'full', 'reduced']

export type SkyMapTier = 'none' | '4k' | '8k'
