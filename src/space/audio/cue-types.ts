// Types for the scene-event to sound-cue mapping.
import type { BodyId, CameraMode, TravelMode } from '@site/scene/api'

export type AudioPhase = 'idle' | 'spooling' | 'cruising'
export type TickVariant = 'route' | 'panel'

export interface AudioSceneState {
  body: BodyId
  camera: CameraMode
  /** Idle, or an FTL trip spooling up / cruising. */
  phase: AudioPhase
  traveling: boolean
  approach: boolean
  tripMode: TravelMode | null
}

export type AudioCue =
  | { kind: 'spool'; durationMs: number }
  | { kind: 'cruise'; on: boolean }
  | { kind: 'release' }
  | { kind: 'radio'; body: BodyId | null }
  | { kind: 'tick'; variant: TickVariant }

export interface AudioMapResult {
  state: AudioSceneState
  cues: AudioCue[]
}
