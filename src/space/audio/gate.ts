// Pure settings gating for the audio engine: enabled/volume/unlock/hidden -> master gain.

export const FADE_MS = 150
export const DEFAULT_VOLUME = 60

export interface SoundSettings {
  enabled: boolean
  volume: number
}

export interface AudioGateContext {
  /** True after the first user gesture allowed creating the AudioContext. */
  unlocked: boolean
  /** True while the tab is hidden (visibilitychange). */
  hidden: boolean
}

export interface AudioGate {
  /** True when sound may be audible (unlocked, enabled, tab visible). */
  active: boolean
  /** Target master gain (0 when silent). */
  targetGain: number
  /** True when the AudioContext should be suspended (hidden, or disabled after the fade). */
  suspend: boolean
}

/** Volume 0..100 -> gain 0..1 (square-root taper: 100 % is unity, 60 % is about -2.2 dB). */
export function volumeToGain(volume: number): number {
  const v = Number.isFinite(volume) ? Math.min(100, Math.max(0, volume)) : 0
  return Math.sqrt(v / 100)
}

export function audioGate(sound: SoundSettings, { unlocked, hidden }: AudioGateContext): AudioGate {
  const active = unlocked && sound.enabled && !hidden
  return {
    active,
    targetGain: active ? volumeToGain(sound.volume) : 0,
    suspend: !active,
  }
}
