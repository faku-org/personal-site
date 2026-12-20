// Particle budgets at "scale 1". Buffers are allocated once for MAX_PARTICLE_SCALE.

export const BASE_ARC_PER_LOOP = 2400
export const BASE_CME = 40000
export const BASE_FTL = 10000
export const MAX_PARTICLE_SCALE = 1.5
export const MAX_BLOOM_MIPS = 8
export const FTL_OFF_SCALE = 0.15 // keeps the FTL tunnel readable with particles off

export const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
