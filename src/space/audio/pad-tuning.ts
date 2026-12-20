// Deterministic tuning for the calm harmonic pads, shared by the live Web Audio voice
// (synth-radio.ts) and the offline bed renderer (tools/render-audio-beds.ts). Pure math,
// no DOM or Web Audio, so it also runs in Bun tests/tools.
import { mulberry32 } from './synth-noise'

export interface PadPartial {
  /** Semitone offset from the root note. */
  semitones: number
  /** Linear gain relative to the voice sum. */
  level: number
  wave: 'sine' | 'triangle'
  /** Slight detune in cents for a soft chorus between partials. */
  detuneCents: number
}

export interface PadTuning {
  rootHz: number
  partials: PadPartial[]
  /** Lowpass filter centre and slow sweep. */
  cutoffHz: number
  cutoffSweepHz: number
  cutoffRateHz: number
  /** Slow amplitude breathing. */
  breathRateHz: number
  breathDepth: number
  /** Subtle filtered air noise. */
  airCutoffHz: number
  airLevel: number
}

// Warm roots, C2 to C3: low enough to feel like a room, high enough to hear on laptop speakers.
const ROOTS = [65.41, 73.42, 82.41, 87.31, 98.0, 110.0, 116.54, 123.47, 130.81] as const

// Consonant ambient colours (semitone offsets): major add9, minor, sus4, open add9, sus2.
const MODES = [
  [0, 7, 12, 16, 19],
  [0, 7, 12, 15, 19],
  [0, 5, 12, 16, 19],
  [0, 7, 14, 19, 24],
  [0, 7, 12, 14, 19],
] as const

// Root and fifth carry the bed; the upper colour notes stay faint. Sine first, one soft
// triangle on the octave for warmth without buzz.
const LEVELS = [0.1, 0.066, 0.047, 0.035, 0.024] as const
const WAVES: readonly PadPartial['wave'][] = ['sine', 'sine', 'triangle', 'sine', 'sine']

/** Seed -> calm, stable chord and slow modulation parameters for one body. */
export function padTuning(seed: number): PadTuning {
  const rand = mulberry32(seed * 2654435761)
  const rootHz = ROOTS[Math.floor(rand() * ROOTS.length)]!
  const mode = MODES[Math.floor(rand() * MODES.length)]!
  const partials: PadPartial[] = mode.map((semitones, i) => ({
    semitones,
    level: LEVELS[i]!,
    wave: WAVES[i]!,
    detuneCents: i === 0 ? -2 : -4 + rand() * 8,
  }))
  const cutoffHz = 520 + rand() * 220
  return {
    rootHz,
    partials,
    cutoffHz,
    cutoffSweepHz: 130 + rand() * 120,
    cutoffRateHz: 0.028 + rand() * 0.032,
    breathRateHz: 0.04 + rand() * 0.04,
    breathDepth: 0.12 + rand() * 0.06,
    airCutoffHz: cutoffHz * 1.25,
    airLevel: 0.028 + rand() * 0.012,
  }
}

/** Semitone ratio helper (12-TET). */
export function noteHz(rootHz: number, semitones: number, detuneCents = 0): number {
  return rootHz * 2 ** ((semitones + detuneCents / 100) / 12)
}
