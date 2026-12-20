// Noise, crackle and seeded random helpers.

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
