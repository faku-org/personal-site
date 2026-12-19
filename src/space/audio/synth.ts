// Web Audio synthesis for the ship layer and the radio bed graph.
// Everything takes a BaseAudioContext, so the same code runs live (AudioContext) and
// offline (OfflineAudioContext) for the render script.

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
/** Radio bed bus level (files are normalized to about -24 LUFS). */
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

// --- Noise / buffer helpers ---------------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function makeNoiseBuffer(ctx: BaseAudioContext, seconds = 4, seed = 1): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.max(1, Math.floor(seconds * sr))
  const buffer = ctx.createBuffer(1, len, sr)
  const data = buffer.getChannelData(0)
  const rand = mulberry32(seed)
  for (let i = 0; i < len; i++) data[i] = rand() * 2 - 1
  return buffer
}

/** Very light, looping radio crackle: sparse short band-limited pops. */
export function makeCrackleBuffer(ctx: BaseAudioContext, seed = 7, seconds = 6): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.max(1, Math.floor(seconds * sr))
  const buffer = ctx.createBuffer(1, len, sr)
  const data = buffer.getChannelData(0)
  const rand = mulberry32(seed)
  const count = Math.round(3.5 * seconds)
  for (let c = 0; c < count; c++) {
    const pos = Math.floor((0.05 + rand() * (seconds - 0.15)) * sr)
    const dur = Math.floor((0.004 + rand() * 0.008) * sr)
    const freq = 600 + rand() * 2200
    const decay = 0.0008 + rand() * 0.0018
    const amp = 0.009 + rand() * 0.012
    const phase = rand() * Math.PI * 2
    for (let i = 0; i < dur && pos + i < len; i++) {
      const t = i / sr
      const env = Math.exp(-t / decay) * Math.min(1, i / 8)
      data[pos + i]! += Math.sin(2 * Math.PI * freq * t + phase) * env * amp
    }
  }
  return buffer
}

// --- Ship layer ---------------------------------------------------------------------------

/** Low hull hum: two detuned low oscillators + filtered noise, very quiet, slow LFO. */
export function startHum(ctx: BaseAudioContext, out: AudioNode, when = 0): RunningVoice {
  const level = ctx.createGain()
  level.gain.value = 1
  level.connect(out)

  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 300
  lowpass.Q.value = 0.5
  lowpass.connect(level)

  const o1 = ctx.createOscillator()
  o1.type = 'sine'
  o1.frequency.value = 48
  const g1 = ctx.createGain()
  g1.gain.value = 0.036
  o1.connect(g1)
  g1.connect(lowpass)

  const o2 = ctx.createOscillator()
  o2.type = 'triangle'
  o2.frequency.value = 48.4
  const g2 = ctx.createGain()
  g2.gain.value = 0.016
  o2.connect(g2)
  g2.connect(lowpass)

  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 6, 11)
  noise.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 260
  band.Q.value = 0.7
  const noiseGain = ctx.createGain()
  noiseGain.gain.value = 0.09
  noise.connect(band)
  band.connect(noiseGain)
  noiseGain.connect(lowpass)

  // Slow LFOs: breathing level and drifting filter cutoff.
  const lfoAmp = ctx.createOscillator()
  lfoAmp.type = 'sine'
  lfoAmp.frequency.value = 0.063
  const lfoAmpGain = ctx.createGain()
  lfoAmpGain.gain.value = 0.16
  lfoAmp.connect(lfoAmpGain)
  lfoAmpGain.connect(level.gain)

  const lfoFilter = ctx.createOscillator()
  lfoFilter.type = 'sine'
  lfoFilter.frequency.value = 0.041
  const lfoFilterGain = ctx.createGain()
  lfoFilterGain.gain.value = 55
  lfoFilter.connect(lfoFilterGain)
  lfoFilterGain.connect(lowpass.frequency)

  for (const src of [o1, o2, noise, lfoAmp, lfoFilter]) src.start(when)

  return {
    stop(stopAt = ctx.currentTime) {
      const t = Math.max(stopAt, when)
      const g = level.gain
      g.cancelScheduledValues(t)
      g.setValueAtTime(g.value, t)
      g.linearRampToValueAtTime(0, t + FADE_SECONDS)
      for (const src of [o1, o2, noise, lfoAmp, lfoFilter]) src.stop(t + FADE_SECONDS + 0.02)
    },
  }
}

/** FTL spool: rising filtered noise + pitch sweep over the travel-start duration. */
export function scheduleSpool(
  ctx: BaseAudioContext,
  out: AudioNode,
  durationMs: number,
  when = 0,
): void {
  const dur = Math.max(0.3, durationMs / 1000)
  const end = when + dur

  // Filtered noise rising in cutoff and level.
  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 4, 21)
  noise.loop = true
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 2.6
  bp.frequency.setValueAtTime(150, when)
  bp.frequency.exponentialRampToValueAtTime(1900, end)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, when)
  ng.gain.linearRampToValueAtTime(0.24, when + dur * 0.62)
  ng.gain.linearRampToValueAtTime(0.0001, end)
  noise.connect(bp)
  bp.connect(ng)
  ng.connect(out)

  // Pitch sweep: sawtooth + octave partial through a rising lowpass.
  const saw = ctx.createOscillator()
  saw.type = 'sawtooth'
  saw.frequency.setValueAtTime(52, when)
  saw.frequency.exponentialRampToValueAtTime(190, end)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.Q.value = 1.1
  lp.frequency.setValueAtTime(160, when)
  lp.frequency.exponentialRampToValueAtTime(1050, end)
  const sg = ctx.createGain()
  sg.gain.setValueAtTime(0.0001, when)
  sg.gain.linearRampToValueAtTime(0.11, when + dur * 0.62)
  sg.gain.linearRampToValueAtTime(0.0001, end)
  saw.connect(lp)
  lp.connect(sg)
  sg.connect(out)

  const sine = ctx.createOscillator()
  sine.type = 'sine'
  sine.frequency.setValueAtTime(104, when)
  sine.frequency.exponentialRampToValueAtTime(380, end)
  const gs = ctx.createGain()
  gs.gain.setValueAtTime(0.0001, when)
  gs.gain.linearRampToValueAtTime(0.045, when + dur * 0.62)
  gs.gain.linearRampToValueAtTime(0.0001, end)
  sine.connect(gs)
  gs.connect(out)

  const stopAt = end + 0.05
  noise.start(when)
  noise.stop(stopAt)
  saw.start(when)
  saw.stop(stopAt)
  sine.start(when)
  sine.stop(stopAt)
}

/** Held FTL cruise drone. */
export function startCruise(ctx: BaseAudioContext, out: AudioNode, when = 0): RunningVoice {
  const bus = ctx.createGain()
  bus.gain.setValueAtTime(0.0001, when)
  bus.gain.linearRampToValueAtTime(2.0, when + 0.5)
  bus.connect(out)

  const trem = ctx.createGain()
  trem.gain.value = 0.86
  trem.connect(bus)

  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 380
  lp.Q.value = 0.8
  lp.connect(trem)

  const specs: [OscillatorType, number, number][] = [
    ['sawtooth', 57, 0.028],
    ['sine', 85.5, 0.02],
    ['triangle', 113.5, 0.012],
  ]
  const oscs: OscillatorNode[] = []
  for (const [type, freq, gain] of specs) {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    const g = ctx.createGain()
    g.gain.value = gain
    o.connect(g)
    g.connect(lp)
    o.start(when)
    oscs.push(o)
  }

  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 5, 31)
  noise.loop = true
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 520
  bp.Q.value = 0.9
  const ng = ctx.createGain()
  ng.gain.value = 0.055
  noise.connect(bp)
  bp.connect(ng)
  ng.connect(trem)
  noise.start(when)

  const lfo = ctx.createOscillator()
  lfo.type = 'sine'
  lfo.frequency.value = 0.27
  const lfoGain = ctx.createGain()
  lfoGain.gain.value = 0.11
  lfo.connect(lfoGain)
  lfoGain.connect(trem.gain)
  lfo.start(when)

  return {
    stop(stopAt = ctx.currentTime) {
      const t = Math.max(stopAt, when)
      const g = bus.gain
      g.cancelScheduledValues(t)
      g.setValueAtTime(g.value, t)
      g.linearRampToValueAtTime(0, t + FADE_SECONDS)
      const endAt = t + FADE_SECONDS + 0.02
      for (const src of [noise, lfo, ...oscs]) src.stop(endAt)
    },
  }
}

/** FTL release: soft low thump + filtered noise tail. */
export function scheduleRelease(ctx: BaseAudioContext, out: AudioNode, when = 0): void {
  // Low thump with a pitch drop.
  const thump = ctx.createOscillator()
  thump.type = 'sine'
  thump.frequency.setValueAtTime(64, when)
  thump.frequency.exponentialRampToValueAtTime(34, when + 0.35)
  const tg = ctx.createGain()
  tg.gain.setValueAtTime(0.0001, when)
  tg.gain.linearRampToValueAtTime(0.32, when + 0.012)
  tg.gain.exponentialRampToValueAtTime(0.0005, when + 0.45)
  thump.connect(tg)
  tg.connect(out)
  thump.start(when)
  thump.stop(when + 0.5)

  // Noise tail, lowpass closing down.
  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 2, 41)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.Q.value = 0.7
  lp.frequency.setValueAtTime(1500, when)
  lp.frequency.exponentialRampToValueAtTime(240, when + 1.1)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, when)
  ng.gain.linearRampToValueAtTime(0.08, when + 0.03)
  ng.gain.exponentialRampToValueAtTime(0.0005, when + 1.2)
  noise.connect(lp)
  lp.connect(ng)
  ng.connect(out)
  noise.start(when)
  noise.stop(when + 1.25)
}

/** Short, quiet filtered click for UI ticks (route selection, panel open/close). */
export function scheduleTick(
  ctx: BaseAudioContext,
  out: AudioNode,
  variant: 'route' | 'panel',
  when = 0,
): void {
  const freq = variant === 'route' ? 1250 : 1750
  const tone = variant === 'route' ? 920 : 1240

  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 0.08, variant === 'route' ? 51 : 52)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = freq
  bp.Q.value = 1.8
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, when)
  ng.gain.linearRampToValueAtTime(0.12, when + 0.003)
  ng.gain.exponentialRampToValueAtTime(0.0005, when + 0.03)
  noise.connect(bp)
  bp.connect(ng)
  ng.connect(out)
  noise.start(when)
  noise.stop(when + 0.04)

  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(tone, when)
  const og = ctx.createGain()
  og.gain.setValueAtTime(0.0001, when)
  og.gain.linearRampToValueAtTime(0.08, when + 0.004)
  og.gain.exponentialRampToValueAtTime(0.0005, when + 0.028)
  osc.connect(og)
  og.connect(out)
  osc.start(when)
  osc.stop(when + 0.035)
}

// --- Radio bed ----------------------------------------------------------------------------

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
