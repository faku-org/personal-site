// Master bus and voice types for the ship layer and calm pad beds.

export interface RunningVoice {
  stop(when?: number): void
}

export interface MasterChain {
  /** Sum bus for every source. */
  input: GainNode
  /** Settings-controlled master gain (volume, enable fade, limiter input). */
  master: GainNode
  /** Gentle bus compressor. */
  compressor: DynamicsCompressorNode
  /** Safety limiter: keeps peaks below about -4 dBFS. */
  limiter: DynamicsCompressorNode
}

export const FADE_SECONDS = 0.15
/** Pad bed bus level: sits right under the ship layer, quiet ambient by design. */
export const RADIO_BUS_LEVEL = 0.55

export function createMasterChain(ctx: BaseAudioContext): MasterChain {
  const input = ctx.createGain()
  const master = ctx.createGain()
  master.gain.value = 0
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -14
  compressor.knee.value = 10
  compressor.ratio.value = 2.5
  compressor.attack.value = 0.015
  compressor.release.value = 0.25
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -4
  limiter.knee.value = 0
  limiter.ratio.value = 20
  limiter.attack.value = 0.001
  limiter.release.value = 0.08
  input.connect(master)
  master.connect(compressor)
  compressor.connect(limiter)
  limiter.connect(ctx.destination)
  return { input, master, compressor, limiter }
}
