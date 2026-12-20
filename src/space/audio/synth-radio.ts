// Radio bed voice: looping decoded buffer plus a faint live crackle layer.
import { makeCrackleBuffer } from './synth-noise'

export interface RadioVoice {
  /** Fade gain node, start at 0; the engine schedules crossfades on it. */
  gain: GainNode
  start(when: number): void
  stop(when: number): void
}

/**
 * One radio bed: looping decoded buffer, band-limited 300 Hz–4 kHz, plus light crackle.
 * The caller schedules equal-power crossfades on `gain`.
 */
export function createRadioVoice(
  ctx: BaseAudioContext,
  out: AudioNode,
  buffer: AudioBuffer,
  seed = 7,
): RadioVoice {
  // The decoded files are already band-limited to 300 Hz–4 kHz and carry light crackle; this
  // chain adds a faint live crackle layer on top and the per-voice crossfade gain.
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(out)

  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  src.connect(gain)

  const crackle = ctx.createBufferSource()
  crackle.buffer = makeCrackleBuffer(ctx, seed, 6)
  crackle.loop = true
  const cg = ctx.createGain()
  cg.gain.value = 1
  crackle.connect(cg)
  cg.connect(gain)

  return {
    gain,
    start(when: number) {
      src.start(when)
      crackle.start(when)
    },
    stop(when: number) {
      try {
        src.stop(when)
        crackle.stop(when)
      } catch {
        // already stopped
      }
    },
  }
}
