// Screen-space geometry of the bodies: the map projection of the camera drawn this frame. The body view
// is the map camera parked next to the body, so the framed body's circle, the map's circles, the hit
// circles and the labels all come from the same projection (with the principal point of the panel).
import type { BodyId, ScreenCircle } from './contract'
import type { AdapterState } from './adapter-state'

export interface GeometryApi {
  bodyScreen: () => ScreenCircle | null
  bodyScreenCircle: (b: BodyId) => ScreenCircle | null
}

/** Map labels (and pick circles) show only while the body view is this far from being the frame. */
const LABEL_FOCUS_MAX = 0.35
/** Apparent radius of the pulsar's star over its tile's unit sphere: 1 / sqrt(1 - compactness). */
const PULSAR_APPARENT = 1 / Math.sqrt(1 - 0.42)

function bodyScreenCircle(s: AdapterState, b: BodyId): ScreenCircle | null {
  const box = s.mapApi.canvasBox()
  if (!box || box.w === 0 || box.h === 0) return null
  if (s.trip || !s.ready || !s.R.sceneEnabled) return null
  const m = s.mapApi.layoutFor(box.w, box.h)
  const body = m.layout.bodies.find((x) => x.id === b)
  if (!body || !body.visible) return null
  if (s.cameraMode === 'map') {
    if (m.focusW >= LABEL_FOCUS_MAX) return null
    return { x: box.left + body.x, y: box.top + body.y, r: body.r }
  }
  if (b !== s.body) return null
  return {
    x: box.left + body.x,
    y: box.top + body.y,
    r: body.r * (b === 'pulsar' ? PULSAR_APPARENT : 1),
  }
}

export function createGeometryApi(s: AdapterState): GeometryApi {
  return {
    bodyScreen: () => (s.cameraMode === 'map' ? null : bodyScreenCircle(s, s.body)),
    bodyScreenCircle: (b) => bodyScreenCircle(s, b),
  }
}
