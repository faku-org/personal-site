// Periodic automatic-quality sampling shared by the debug page and the controller.

import { rollingMean, stepAuto, type AutoState } from './auto'
import type { Tier } from './tiers'

const AUTO_TICK_MS = 250
const SAMPLE_WINDOW = 60
const MIN_SAMPLES = 30

interface AutoTickerOptions {
  enabled: () => boolean
  getState: () => AutoState | undefined
  setState: (s: AutoState) => void
  frames: number[]
  gpus: number[]
  onTier: (tier: Tier) => void
}

export function createAutoTicker(opts: AutoTickerOptions) {
  let lastTick = 0
  return (now: number) => {
    const state = opts.getState()
    if (!opts.enabled() || !state || now - lastTick < AUTO_TICK_MS) return
    if (opts.frames.length < MIN_SAMPLES) return
    lastTick = now
    const next = stepAuto(state, {
      now,
      frameMs: rollingMean(opts.frames, SAMPLE_WINDOW),
      gpuMs: opts.gpus.length >= MIN_SAMPLES ? rollingMean(opts.gpus, SAMPLE_WINDOW) : undefined,
    })
    const changed = next.tier !== state.tier
    opts.setState(next)
    if (!changed) return
    opts.frames.length = 0
    opts.gpus.length = 0
    opts.onTier(next.tier)
  }
}
