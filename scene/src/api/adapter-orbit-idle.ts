// Shared input-idle helpers: reduced-motion check, idle timer and last-input tracking.
import type { AdapterState } from './adapter-state'

const IDLE_RETURN_MS = 6000

export function isReduced(s: AdapterState) {
  return s.R.motion === 'reduced'
}

export function cancelIdleCut(s: AdapterState) {
  if (s.idleCutTimer !== undefined) {
    window.clearTimeout(s.idleCutTimer)
    s.idleCutTimer = undefined
  }
}

export function noteInput(s: AdapterState, now: number) {
  s.orbitInput.lastInput = now
  s.orbitInput.returning = false
  cancelIdleCut(s)
}

export function scheduleIdleCut(s: AdapterState) {
  if (!isReduced(s)) return
  cancelIdleCut(s)
  s.idleCutTimer = window.setTimeout(() => {
    s.idleCutTimer = undefined
    if (!isReduced(s) || s.trip || s.approach || s.pointers.size > 0) return
    // Idle return only resets the orbit angles; the zoom persists.
    s.orbitInput.offAz = 0
    s.orbitInput.offEl = 0
    s.orbitInput.velAz = 0
    s.orbitInput.velEl = 0
    s.tripApi.renderStillOnce()
  }, IDLE_RETURN_MS)
}
