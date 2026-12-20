// Automatic quality: a pure state machine. The caller feeds it one sample per
// tick (rolling averages) and applies the returned tier; nothing here touches
// the DOM, the clock or the GPU, so it is unit-testable.
//
// Rules
//  - Down one tier when the rolling frame time stays above DOWN_MS for DOWN_HOLD_MS.
//  - Up one tier only when there is headroom: below the adapter-picked ceiling,
//    after UP_DWELL_MS without changes, and the next tier's *predicted* GPU time
//    stays under UP_PRED_MS for UP_HOLD_MS. Without GPU timing (no
//    timestamp-query) frame time is vsync-bound and says nothing about headroom,
//    so a blind retry is only allowed after BLIND_UP_DWELL_MS.
//  - Anti-oscillation: if a tier reached by an upgrade is left again, that
//    upgrade is rejected for the session (the ceiling drops below it).
//    Every change opens a SETTLE_MS window in which samples are ignored.

import { TIERS, type Tier } from './tiers'
import { TIER_TABLE } from './tier-table'
import {
  BLIND_UP_DWELL_MS,
  BLIND_UP_FRAME_MS,
  DOWN_HOLD_MS,
  DOWN_MS,
  SETTLE_MS,
  UP_DWELL_MS,
  UP_HOLD_MS,
  UP_PRED_MS,
} from './auto-constants'

export interface AutoState {
  tier: Tier
  ceiling: Tier
  lastChange: number // ms timestamp of the last tier change (or start)
  overSince: number | null
  underSince: number | null
  lastWasUp: boolean
}

interface AutoSample {
  now: number // ms
  frameMs: number // rolling average frame time
  gpuMs?: number // rolling average GPU time, when timestamp-query is available
}

const tierIndex = (t: Tier) => TIERS.indexOf(t)

export function initAuto(tier: Tier, now: number): AutoState {
  return {
    tier,
    ceiling: tier,
    lastChange: now,
    overSince: null,
    underSince: null,
    lastWasUp: false,
  }
}

export function predictedGpuMs(gpuMs: number, from: Tier, to: Tier) {
  return (gpuMs * TIER_TABLE[to].cost) / TIER_TABLE[from].cost
}

function stepDown(s: AutoState, x: AutoSample, i: number): AutoState | undefined {
  if (x.frameMs <= DOWN_MS) return undefined
  const overSince = s.overSince ?? x.now
  if (x.now - overSince >= DOWN_HOLD_MS && i > 0) {
    const tier = TIERS[i - 1]!
    return {
      tier,
      // An upgrade that did not hold is not tried again.
      ceiling: s.lastWasUp ? tier : s.ceiling,
      lastChange: x.now,
      overSince: null,
      underSince: null,
      lastWasUp: false,
    }
  }
  return s.overSince === overSince && s.underSince === null
    ? s
    : { ...s, overSince, underSince: null }
}

function canUpgrade(s: AutoState, x: AutoSample, next: Tier | undefined): boolean {
  if (!next || tierIndex(next) > tierIndex(s.ceiling)) return false
  if (x.now - s.lastChange < UP_DWELL_MS) return false
  if (x.gpuMs !== undefined) return predictedGpuMs(x.gpuMs, s.tier, next) < UP_PRED_MS
  return x.frameMs <= BLIND_UP_FRAME_MS && x.now - s.lastChange >= BLIND_UP_DWELL_MS
}

function stepUp(s: AutoState, x: AutoSample, i: number): AutoState {
  const next = i < TIERS.length - 1 ? TIERS[i + 1]! : undefined
  if (!canUpgrade(s, x, next) || !next)
    return s.overSince === null && s.underSince === null
      ? s
      : { ...s, overSince: null, underSince: null }
  const underSince = s.underSince ?? x.now
  const hold = x.gpuMs !== undefined ? UP_HOLD_MS : 0
  if (x.now - underSince >= hold) {
    return {
      ...s,
      tier: next,
      lastChange: x.now,
      overSince: null,
      underSince: null,
      lastWasUp: true,
    }
  }
  return { ...s, overSince: null, underSince }
}

export function stepAuto(s: AutoState, x: AutoSample): AutoState {
  if (x.now - s.lastChange < SETTLE_MS) return s
  const i = tierIndex(s.tier)
  return stepDown(s, x, i) ?? stepUp(s, x, i)
}

// Rolling mean over the last `n` positive samples.
export function rollingMean(samples: readonly number[], n = 60): number {
  const w = samples.slice(-n)
  return w.length ? w.reduce((a, b) => a + b, 0) / w.length : 0
}

export * from './auto-constants'
