// Renders the calm synthesized bed loops in public/audio/ (16 s, mono, seamless) from the
// same seeded tuning the live Web Audio voice uses (src/space/audio/pad-tuning.ts).
// Usage: bun tools/render-audio-beds.ts  (needs ffmpeg with libopus + aac on PATH)
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RADIO_SEEDS } from '../src/space/audio/seeds'
import { noteHz, padTuning, type PadTuning } from '../src/space/audio/pad-tuning'
import { mulberry32 } from '../src/space/audio/synth-noise'

const repo = join(import.meta.dir, '..')
const SR = 48000
const DURATION = 16
const N = SR * DURATION
const TAU = Math.PI * 2

interface PartialSpec {
  freq: number
  level: number
  triangle: boolean
  phase: number
}

// Quantize every frequency/rate to an integer number of cycles per loop for seamless phase.
const quant = (hz: number) => Math.max(1, Math.round(hz * DURATION)) / DURATION

function preparePartials(tune: PadTuning, rand: () => number): PartialSpec[] {
  return tune.partials.map((p) => ({
    freq: quant(noteHz(tune.rootHz, p.semitones, p.detuneCents)),
    level: p.level,
    triangle: p.wave === 'triangle',
    phase: rand() * TAU,
  }))
}

// Tonal chord -> two cascaded one-pole lowpasses with slow cutoff drift. Run two periods
// and keep the second so the filter is in its periodic steady state (seamless loop).
function renderChord(
  tune: PadTuning,
  partials: PartialSpec[],
  cutoffRate: number,
  cutoffPhase: number,
  out: Float32Array,
) {
  let y1 = 0
  let y2 = 0
  for (let pass = 0; pass < 2; pass++) {
    for (let n = 0; n < N; n++) {
      const t = n / SR
      let x = 0
      for (const p of partials) {
        const ph = TAU * p.freq * t + p.phase
        const s = p.triangle ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph)
        x += s * p.level
      }
      const cutoff =
        tune.cutoffHz + tune.cutoffSweepHz * Math.sin(TAU * cutoffRate * t + cutoffPhase)
      const fc = Math.min(cutoff, SR * 0.45)
      const a = 1 - Math.exp((-TAU * fc) / SR)
      y1 += a * (x - y1)
      y2 += a * (y1 - y2)
      if (pass === 1) out[n] = y2
    }
  }
}

// Slow breathing on the pad.
function applyBreath(tune: PadTuning, breathRate: number, breathPhase: number, out: Float32Array) {
  for (let n = 0; n < N; n++) {
    const t = n / SR
    out[n]! *= 1 + tune.breathDepth * Math.sin(TAU * breathRate * t + breathPhase)
  }
}

// Subtle filtered air noise with a tail-into-head loop crossfade, following the breath.
function addAir(
  tune: PadTuning,
  seed: number,
  breathRate: number,
  breathPhase: number,
  out: Float32Array,
) {
  const cross = Math.round(1.5 * SR)
  const raw = new Float32Array(N + cross)
  const nrand = mulberry32(seed * 104729 + 3)
  const airA = 1 - Math.exp((-TAU * tune.airCutoffHz) / SR)
  let airState = 0
  for (let i = 0; i < raw.length; i++) {
    airState += airA * (nrand() * 2 - 1 - airState)
    raw[i] = airState
  }
  for (let n = 0; n < N; n++) {
    let noise: number
    if (n < cross) {
      const w = n / cross
      noise = raw[n]! * w + raw[N + n]! * (1 - w)
    } else {
      noise = raw[n]!
    }
    const t = n / SR
    const breath = 1 + tune.breathDepth * Math.sin(TAU * breathRate * t + breathPhase)
    out[n]! += noise * tune.airLevel * breath
  }
}

// Normalize to a gentle bed level (~ -24 dBFS RMS, peaks well under 0 dBFS).
function normalizeBed(out: Float32Array) {
  let sum = 0
  let peak = 0
  for (let n = 0; n < N; n++) {
    const v = out[n]!
    sum += v * v
    if (Math.abs(v) > peak) peak = Math.abs(v)
  }
  const rms = Math.sqrt(sum / N)
  let scale = rms > 0 ? 0.0631 / rms : 1
  if (peak * scale > 0.95) scale = 0.95 / peak
  for (let n = 0; n < N; n++) out[n]! *= scale
}

function renderBed(seed: number): Float32Array {
  const tune = padTuning(seed)
  const rand = mulberry32(seed * 7919 + 13)
  const out = new Float32Array(N)
  const partials = preparePartials(tune, rand)
  const cutoffRate = quant(tune.cutoffRateHz)
  const cutoffPhase = rand() * TAU
  const breathRate = quant(tune.breathRateHz)
  const breathPhase = rand() * TAU
  renderChord(tune, partials, cutoffRate, cutoffPhase, out)
  applyBreath(tune, breathRate, breathPhase, out)
  addAir(tune, seed, breathRate, breathPhase, out)
  normalizeBed(out)
  return out
}

function writeWav(path: string, samples: Float32Array): void {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const dv = new DataView(bytes.buffer)
  const str = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i))
  }
  str(0, 'RIFF')
  dv.setUint32(4, 36 + samples.length * 2, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  dv.setUint32(16, 16, true)
  dv.setUint16(20, 1, true)
  dv.setUint16(22, 1, true)
  dv.setUint32(24, SR, true)
  dv.setUint32(28, SR * 2, true)
  dv.setUint16(32, 2, true)
  dv.setUint16(34, 16, true)
  str(36, 'data')
  dv.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!))
    dv.setInt16(44 + i * 2, Math.round(s * 32767), true)
  }
  writeFileSync(path, bytes)
}

function encode(input: string, output: string, args: string[]): void {
  const proc = Bun.spawnSync([
    'ffmpeg',
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    input,
    ...args,
    output,
  ])
  if (proc.exitCode !== 0) {
    throw new Error(`ffmpeg failed for ${output}: ${new TextDecoder().decode(proc.stderr)}`)
  }
}

const temp = mkdtempSync(join(tmpdir(), 'audio-beds-'))
try {
  for (const [body, seed] of Object.entries(RADIO_SEEDS)) {
    const samples = renderBed(seed)
    const wav = join(temp, `${body}.wav`)
    writeWav(wav, samples)
    const ogg = join(repo, 'public', 'audio', `${body}.ogg`)
    const m4a = join(repo, 'public', 'audio', `${body}.m4a`)
    encode(wav, ogg, [
      '-c:a',
      'libopus',
      '-b:a',
      '40k',
      '-vbr',
      'on',
      '-application',
      'audio',
      '-ac',
      '1',
    ])
    encode(wav, m4a, ['-c:a', 'aac', '-b:a', '48k', '-ac', '1', '-movflags', '+faststart'])
    const oggSize = Bun.file(ogg).size
    const m4aSize = Bun.file(m4a).size
    console.log(
      `${body}: ogg ${(oggSize / 1024).toFixed(1)} KB, m4a ${(m4aSize / 1024).toFixed(1)} KB`,
    )
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
