// Noise and seeded random helpers.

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
