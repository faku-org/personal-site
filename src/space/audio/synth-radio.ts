// Pad bed voice: a calm, seeded harmonic pad (warm drone chord, slow filter drift and
// breathing, a whisper of filtered air). No samples, no crackle, no harsh radio band.
import { noteHz, padTuning, type PadTuning } from './pad-tuning'
import { makeNoiseBuffer } from './synth-noise'

export interface RadioVoice {
  /** Fade gain node, start at 0; the engine schedules crossfades on it. */
  gain: GainNode
  start(when: number): void
  stop(when: number): void
}

/**
 * One body's calm pad bed. `seed` selects the chord and slow modulation parameters; the
 * caller schedules equal-power crossfades on `gain`.
 */
function addPartials(
  ctx: BaseAudioContext,
  tune: PadTuning,
  dest: AudioNode,
  sources: AudioScheduledSourceNode[],
) {
  // Chord partials, very slightly detuned against each other for a soft chorus.
  for (const partial of tune.partials) {
    const osc = ctx.createOscillator()
    osc.type = partial.wave
    osc.frequency.value = noteHz(tune.rootHz, partial.semitones)
    osc.detune.value = partial.detuneCents
    const level = ctx.createGain()
    level.gain.value = partial.level
    osc.connect(level)
    level.connect(dest)
    sources.push(osc)
  }
}

function addAir(
  ctx: BaseAudioContext,
  tune: PadTuning,
  seed: number,
  dest: AudioNode,
  sources: AudioScheduledSourceNode[],
) {
  // Subtle air: lowpassed noise at a whisper, following the same slow breath.
  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 6, seed * 31 + 7)
  noise.loop = true
  const airLp = ctx.createBiquadFilter()
  airLp.type = 'lowpass'
  airLp.Q.value = 0.3
  airLp.frequency.value = tune.airCutoffHz
  const airGain = ctx.createGain()
  airGain.gain.value = tune.airLevel
  noise.connect(airLp)
  airLp.connect(airGain)
  airGain.connect(dest)
  sources.push(noise)
}

export function createRadioVoice(ctx: BaseAudioContext, out: AudioNode, seed = 7): RadioVoice {
  const tune = padTuning(seed)

  // Per-voice crossfade gain (starts silent; the engine fades it in over the crossfade).
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(out)

  // Slow breathing on the whole pad, average unity.
  const breath = ctx.createGain()
  breath.gain.value = 1
  breath.connect(gain)

  const breathLfo = ctx.createOscillator()
  breathLfo.type = 'sine'
  breathLfo.frequency.value = tune.breathRateHz
  const breathDepth = ctx.createGain()
  breathDepth.gain.value = tune.breathDepth
  breathLfo.connect(breathDepth)
  breathDepth.connect(breath.gain)

  // Warm lowpass whose cutoff drifts slowly across the chord.
  const toneLp = ctx.createBiquadFilter()
  toneLp.type = 'lowpass'
  toneLp.Q.value = 0.4
  toneLp.frequency.value = tune.cutoffHz
  toneLp.connect(breath)

  const cutoffLfo = ctx.createOscillator()
  cutoffLfo.type = 'sine'
  cutoffLfo.frequency.value = tune.cutoffRateHz
  const cutoffDepth = ctx.createGain()
  cutoffDepth.gain.value = tune.cutoffSweepHz
  cutoffLfo.connect(cutoffDepth)
  cutoffDepth.connect(toneLp.frequency)

  const sources: AudioScheduledSourceNode[] = [breathLfo, cutoffLfo]
  addPartials(ctx, tune, toneLp, sources)
  addAir(ctx, tune, seed, breath, sources)

  let started = false
  let stopped = false

  return {
    gain,
    start(when: number) {
      if (started) return
      started = true
      for (const src of sources) src.start(when)
    },
    stop(when: number) {
      if (!started || stopped) return
      stopped = true
      try {
        for (const src of sources) src.stop(when)
      } catch {
        // already stopped
      }
    },
  }
}
