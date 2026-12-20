// Ship layer: warm room hum, gentle FTL whoosh/cruise/release and soft UI chimes.
// Everything here is calm and rounded: sine/triangle tones, slow envelopes, lowpass air.
import { FADE_SECONDS, type RunningVoice } from './synth-master'
import { makeNoiseBuffer } from './synth-noise'

/** Soft room hum: two low sines, a whisper of lowpassed air and slow breathing. */
export function startHum(ctx: BaseAudioContext, out: AudioNode, when = 0): RunningVoice {
  const level = ctx.createGain()
  level.gain.value = 1
  level.connect(out)

  const breath = ctx.createGain()
  breath.gain.value = 1
  breath.connect(level)

  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 260
  lowpass.Q.value = 0.4
  lowpass.connect(breath)

  const o1 = ctx.createOscillator()
  o1.type = 'sine'
  o1.frequency.value = 55
  const g1 = ctx.createGain()
  g1.gain.value = 0.036
  o1.connect(g1)
  g1.connect(lowpass)

  const o2 = ctx.createOscillator()
  o2.type = 'sine'
  o2.frequency.value = 82.5
  const g2 = ctx.createGain()
  g2.gain.value = 0.017
  o2.connect(g2)
  g2.connect(lowpass)

  const o3 = ctx.createOscillator()
  o3.type = 'triangle'
  o3.frequency.value = 110
  const g3 = ctx.createGain()
  g3.gain.value = 0.007
  o3.connect(g3)
  g3.connect(lowpass)

  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 6, 11)
  noise.loop = true
  const air = ctx.createBiquadFilter()
  air.type = 'lowpass'
  air.frequency.value = 320
  air.Q.value = 0.3
  const noiseGain = ctx.createGain()
  noiseGain.gain.value = 0.03
  noise.connect(air)
  air.connect(noiseGain)
  noiseGain.connect(breath)

  // Slow LFOs: breathing level and drifting filter cutoff.
  const lfoAmp = ctx.createOscillator()
  lfoAmp.type = 'sine'
  lfoAmp.frequency.value = 0.06
  const lfoAmpGain = ctx.createGain()
  lfoAmpGain.gain.value = 0.11
  lfoAmp.connect(lfoAmpGain)
  lfoAmpGain.connect(breath.gain)

  const lfoFilter = ctx.createOscillator()
  lfoFilter.type = 'sine'
  lfoFilter.frequency.value = 0.037
  const lfoFilterGain = ctx.createGain()
  lfoFilterGain.gain.value = 45
  lfoFilter.connect(lfoFilterGain)
  lfoFilterGain.connect(lowpass.frequency)

  const sources = [o1, o2, o3, noise, lfoAmp, lfoFilter]
  for (const src of sources) src.start(when)

  return {
    stop(stopAt = ctx.currentTime) {
      const t = Math.max(stopAt, when)
      const g = level.gain
      g.cancelScheduledValues(t)
      g.setValueAtTime(g.value, t)
      g.linearRampToValueAtTime(0, t + FADE_SECONDS)
      for (const src of sources) src.stop(t + FADE_SECONDS + 0.02)
    },
  }
}

/** FTL spool: soft rising air whoosh with a quiet sine fifth gliding up over the trip start. */
export function scheduleSpool(
  ctx: BaseAudioContext,
  out: AudioNode,
  durationMs: number,
  when = 0,
): void {
  const dur = Math.max(0.3, durationMs / 1000)
  const end = when + dur
  const peak = when + dur * 0.66
  const stopAt = end + 0.06

  // Air whoosh: lowpass opening gently, smooth swell in and out.
  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 4, 21)
  noise.loop = true
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.Q.value = 0.5
  lp.frequency.setValueAtTime(240, when)
  lp.frequency.exponentialRampToValueAtTime(820, end)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, when)
  ng.gain.linearRampToValueAtTime(0.07, peak)
  ng.gain.linearRampToValueAtTime(0.0001, end)
  noise.connect(lp)
  lp.connect(ng)
  ng.connect(out)
  noise.start(when)
  noise.stop(stopAt)

  // Soft shimmer: two sine partials gliding up a fifth, fading in slowly.
  const tones: [number, number, number][] = [
    [196, 294, 0.03],
    [294, 440, 0.015],
  ]
  for (const [from, to, level] of tones) {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(from, when)
    osc.frequency.exponentialRampToValueAtTime(to, end)
    const toneLp = ctx.createBiquadFilter()
    toneLp.type = 'lowpass'
    toneLp.Q.value = 0.3
    toneLp.frequency.setValueAtTime(520, when)
    toneLp.frequency.exponentialRampToValueAtTime(1100, end)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.linearRampToValueAtTime(level, peak)
    g.gain.linearRampToValueAtTime(0.0001, end)
    osc.connect(toneLp)
    toneLp.connect(g)
    g.connect(out)
    osc.start(when)
    osc.stop(stopAt)
  }
}

/** Held FTL cruise drone: a calm warm chord breathing slowly, no harsh sawtooth. */
export function startCruise(ctx: BaseAudioContext, out: AudioNode, when = 0): RunningVoice {
  const bus = ctx.createGain()
  bus.gain.setValueAtTime(0.0001, when)
  bus.gain.linearRampToValueAtTime(1, when + 0.6)
  bus.connect(out)

  const breath = ctx.createGain()
  breath.gain.value = 1
  breath.connect(bus)

  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 460
  lp.Q.value = 0.4
  lp.connect(breath)

  const specs: [OscillatorType, number, number][] = [
    ['sine', 110, 0.056],
    ['sine', 165, 0.037],
    ['triangle', 220, 0.022],
    ['sine', 330, 0.01],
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
  const air = ctx.createBiquadFilter()
  air.type = 'lowpass'
  air.frequency.value = 760
  air.Q.value = 0.3
  const ng = ctx.createGain()
  ng.gain.value = 0.015
  noise.connect(air)
  air.connect(ng)
  ng.connect(breath)
  noise.start(when)

  const lfo = ctx.createOscillator()
  lfo.type = 'sine'
  lfo.frequency.value = 0.11
  const lfoGain = ctx.createGain()
  lfoGain.gain.value = 0.13
  lfo.connect(lfoGain)
  lfoGain.connect(breath.gain)
  lfo.start(when)

  const filterLfo = ctx.createOscillator()
  filterLfo.type = 'sine'
  filterLfo.frequency.value = 0.045
  const filterLfoGain = ctx.createGain()
  filterLfoGain.gain.value = 90
  filterLfo.connect(filterLfoGain)
  filterLfoGain.connect(lp.frequency)
  filterLfo.start(when)

  const sources = [noise, lfo, filterLfo, ...oscs]

  return {
    stop(stopAt = ctx.currentTime) {
      const t = Math.max(stopAt, when)
      const g = bus.gain
      g.cancelScheduledValues(t)
      g.setValueAtTime(g.value, t)
      g.linearRampToValueAtTime(0, t + FADE_SECONDS)
      const endAt = t + FADE_SECONDS + 0.02
      for (const src of sources) src.stop(endAt)
    },
  }
}

/** FTL release: a soft warm bloom (quiet sine fifth) settling into a low air tail. */
export function scheduleRelease(ctx: BaseAudioContext, out: AudioNode, when = 0): void {
  const notes: [number, number, number, number][] = [
    // freq, gain, attack, decay end
    [392, 0.045, 0.12, 1.7],
    [587.33, 0.026, 0.16, 1.5],
    [783.99, 0.012, 0.2, 1.2],
  ]
  for (const [freq, level, attack, tail] of notes) {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, when)
    osc.frequency.linearRampToValueAtTime(freq * 0.985, when + tail)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 0.3
    lp.frequency.value = 1200
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.linearRampToValueAtTime(level, when + attack)
    g.gain.exponentialRampToValueAtTime(0.0005, when + tail)
    osc.connect(lp)
    lp.connect(g)
    g.connect(out)
    osc.start(when)
    osc.stop(when + tail + 0.06)
  }

  // Air tail, lowpass closing softly.
  const noise = ctx.createBufferSource()
  noise.buffer = makeNoiseBuffer(ctx, 2, 41)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.Q.value = 0.4
  lp.frequency.setValueAtTime(900, when)
  lp.frequency.exponentialRampToValueAtTime(280, when + 1.5)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, when)
  ng.gain.linearRampToValueAtTime(0.035, when + 0.16)
  ng.gain.exponentialRampToValueAtTime(0.0005, when + 1.55)
  noise.connect(lp)
  lp.connect(ng)
  ng.connect(out)
  noise.start(when)
  noise.stop(when + 1.62)
}

/** Soft rounded chime for UI ticks (route selection, panel open/close). */
export function scheduleTick(
  ctx: BaseAudioContext,
  out: AudioNode,
  variant: 'route' | 'panel',
  when = 0,
): void {
  const base = variant === 'route' ? 659.25 : 523.25
  const fifth = variant === 'route' ? 987.77 : 783.99
  const decay = variant === 'route' ? 0.34 : 0.28
  const attack = 0.018

  const tones: [number, number, number][] = [
    [base, variant === 'route' ? 0.055 : 0.05, decay],
    [fifth, 0.018, decay * 0.8],
    [base * 2, 0.006, decay * 0.55],
  ]
  for (const [freq, level, tail] of tones) {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, when)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.linearRampToValueAtTime(level, when + attack)
    g.gain.exponentialRampToValueAtTime(0.0004, when + tail)
    osc.connect(g)
    g.connect(out)
    osc.start(when)
    osc.stop(when + tail + 0.04)
  }
}
