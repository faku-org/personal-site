// Small helpers shared by the map state (adapter-map) and its camera moves (adapter-map-fly).
import type { MapCamera } from '../map'
import type { AdapterState } from './adapter-state'

export function cloneCam(cam: MapCamera): MapCamera {
  return { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, target: [...cam.target] }
}

export function sameCam(a: MapCamera, b: MapCamera): boolean {
  return (
    a.yaw === b.yaw &&
    a.pitch === b.pitch &&
    a.dist === b.dist &&
    a.target[0] === b.target[0] &&
    a.target[1] === b.target[1] &&
    a.target[2] === b.target[2]
  )
}

/** Tell listeners the map camera changed (labels follow) and redraw when there is no frame loop. */
export function noteMapChange(s: AdapterState) {
  s.emit({ type: 'map-pan', y: 0 })
  if (!s.loop) s.tripApi.renderStillOnce()
}

export function canvasBox(s: AdapterState) {
  if (!s.canvas) return null
  // Layout box without the inset translate (offset* and client* ignore transforms).
  let left = s.canvas.offsetLeft
  let top = s.canvas.offsetTop
  const parent = s.canvas.offsetParent
  if (parent) {
    const p = parent.getBoundingClientRect()
    left += p.left
    top += p.top
  }
  return { left, top, w: s.canvas.clientWidth, h: s.canvas.clientHeight }
}
