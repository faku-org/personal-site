// Pure mapping from scene events to sound cues. No DOM, no Web Audio: tested in Bun.
import type { BodyId, CameraMode, SceneEvent } from '@site/scene/api'
import type { AudioCue, AudioMapResult, AudioSceneState, TickVariant } from './cue-types'

export type * from './cue-types'

export function createAudioState(
  body: BodyId = 'sol',
  camera: CameraMode = 'focus',
): AudioSceneState {
  return {
    body,
    camera,
    phase: 'idle',
    traveling: false,
    approach: false,
    tripMode: null,
  }
}

/** The body whose radio bed should be playing now, or null (travelling, approaching, map). */
export function radioTarget(state: AudioSceneState): BodyId | null {
  if (state.traveling || state.approach || state.camera === 'map') return null
  return state.body
}

export function cueForTick(variant: TickVariant): AudioCue {
  return { kind: 'tick', variant }
}

/**
 * Fold one scene event into the audio state and emit the cues it causes.
 * - travel-start (FTL, not arrival): UI tick + spool over durationMs + cruise drone on, radio off.
 * - travel-start (FTL arrival): enters already at cruise, so only the cruise drone + radio off.
 * - travel-start (fade/cut): radio off, no FTL layer.
 * - travel-end: release (only if the trip was FTL) + radio decision for the new body.
 * - approach active: radio off; approach ends: radio for the current body.
 * - camera map: radio off; camera focus/orbit: radio for the body when settled.
 */
export function reduceAudioEvent(state: AudioSceneState, event: SceneEvent): AudioMapResult {
  const cues: AudioCue[] = []
  switch (event.type) {
    case 'travel-start': {
      const ftl = event.mode === 'ftl'
      const next: AudioSceneState = {
        ...state,
        body: event.to,
        traveling: true,
        approach: false,
        tripMode: event.mode,
        phase: ftl ? (event.arrival ? 'cruising' : 'spooling') : 'idle',
      }
      cues.push({ kind: 'radio', body: null })
      cues.push({ kind: 'tick', variant: 'route' })
      if (ftl) {
        if (!event.arrival) cues.push({ kind: 'spool', durationMs: event.durationMs })
        cues.push({ kind: 'cruise', on: true })
      }
      return { state: next, cues }
    }
    case 'travel-end': {
      const wasFtl = state.tripMode === 'ftl' || state.phase !== 'idle'
      const next: AudioSceneState = {
        ...state,
        body: event.at,
        traveling: false,
        phase: 'idle',
        tripMode: null,
      }
      if (wasFtl) {
        cues.push({ kind: 'release' })
        cues.push({ kind: 'cruise', on: false })
      }
      const target = radioTarget(next)
      cues.push({ kind: 'radio', body: target })
      return { state: next, cues }
    }
    case 'approach': {
      const next: AudioSceneState = { ...state, approach: event.active }
      const target = radioTarget(next)
      cues.push({ kind: 'radio', body: target })
      return { state: next, cues }
    }
    case 'camera': {
      const next: AudioSceneState = { ...state, camera: event.mode }
      const target = radioTarget(next)
      cues.push({ kind: 'radio', body: target })
      return { state: next, cues }
    }
    default:
      return { state, cues }
  }
}

/** Reconcile state with the controller after attaching or unlocking (no events replay). */
export function syncAudioState(
  state: AudioSceneState,
  scene: { body: BodyId; cameraMode: CameraMode; phase: 'booting' | 'idle' | 'traveling' },
): AudioSceneState {
  if (scene.phase === 'traveling') return state
  return {
    ...state,
    body: scene.body,
    camera: scene.cameraMode,
    traveling: false,
    phase: 'idle',
    tripMode: null,
  }
}
