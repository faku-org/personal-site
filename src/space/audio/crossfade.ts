// Pure crossfade scheduling for the per-body pad bed (equal-power, 1.5 s by default).

export const RADIO_CROSSFADE_MS = 1500

export interface CrossfadeCurves {
  /** Fade-in gain curve (0 -> 1), equal-power. */
  in: Float32Array
  /** Fade-out gain curve (1 -> 0), equal-power. */
  out: Float32Array
}

/**
 * Equal-power fade curves over `steps` points: sin/cos so in² + out² = 1 across the fade.
 * Feed to AudioParam.setValueCurveAtTime(curve, now, durationSeconds).
 */
export function equalPowerCurves(steps: number): CrossfadeCurves {
  const n = Math.max(2, Math.floor(steps))
  const fadeIn = new Float32Array(n)
  const fadeOut = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const angle = (t * Math.PI) / 2
    fadeIn[i] = Math.sin(angle)
    fadeOut[i] = Math.cos(angle)
  }
  return { in: fadeIn, out: fadeOut }
}

export interface CrossfadeInput {
  from: string | null
  to: string | null
  durationMs?: number
}

export interface CrossfadePlan {
  /** 'none' when the target is unchanged, 'fade' for any real change. */
  kind: 'none' | 'fade'
  from: string | null
  to: string | null
  durationMs: number
  fadeOut: boolean
  fadeIn: boolean
  /** When to stop the outgoing source after the fade (null = nothing to stop). */
  stopOldAfterMs: number | null
}

export function planCrossfade({
  from,
  to,
  durationMs = RADIO_CROSSFADE_MS,
}: CrossfadeInput): CrossfadePlan {
  const ms = Math.max(0, durationMs)
  if (from === to) {
    return {
      kind: 'none',
      from,
      to,
      durationMs: 0,
      fadeOut: false,
      fadeIn: false,
      stopOldAfterMs: null,
    }
  }
  const fadeOut = from !== null
  const fadeIn = to !== null
  return {
    kind: 'fade',
    from,
    to,
    durationMs: ms,
    fadeOut,
    fadeIn,
    stopOldAfterMs: fadeOut ? ms + 50 : null,
  }
}

/** Scale a curve by a starting gain (for fading out a source that is already part-way). */
export function scaleCurve(curve: Float32Array, factor: number): Float32Array {
  const out = new Float32Array(curve.length)
  for (let i = 0; i < curve.length; i++) out[i] = curve[i]! * factor
  return out
}
