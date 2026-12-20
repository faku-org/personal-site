// Screen-space geometry of the framed body (exact renderer projection, or the per-body estimate).
import type { Renderer, SceneId } from '../renderer'
import type { BodyId, ScreenCircle } from './contract'
import { SCENE_OF } from './body-scene'
import { framed, type AdapterState } from './adapter-state'

export interface GeometryApi {
  bodyScreen: () => ScreenCircle | null
  bodyScreenCircle: (b: BodyId) => ScreenCircle | null
  /** The framed body's disc as last drawn, canvas-relative px (null off the live focus view). */
  canvasDisc: () => ScreenCircle | null
}

// STUB: apparent radius of the framed body as a fraction of the canvas height, from the renderer's
// camera constants (SUN fov 40 / dist 5, PULSAR fov 34 / dist 18 lensed, planets fov 34 / PLANET_DIST).
const RADIUS_EST: Record<SceneId, number | null> = {
  sol: 0.28,
  pulsar: 0.12,
  tierra: 0.45,
  luna: 0.43,
  marte: 0.41,
  jupiter: 0.31,
  saturno: 0.23,
  neptuno: 0.39,
  ftl: null,
  map: null,
}

// The renderer reports the framed body's projection (CSS px relative to the canvas, every frame, null
// during travel) once it has `getBodyScreen`; until then the estimates below stand in.
function screenSource(s: AdapterState): { getBodyScreen?: () => ScreenCircle | null } | undefined {
  return s.renderer as (Renderer & { getBodyScreen?: () => ScreenCircle | null }) | undefined
}

function bodyScreen(s: AdapterState): ScreenCircle | null {
  if (!s.canvas || s.trip || !s.ready || !s.R.sceneEnabled || s.cameraMode === 'map') return null
  const source = screenSource(s)
  if (typeof source?.getBodyScreen !== 'function') return bodyScreenCircle(s, s.body)
  const c = source.getBodyScreen()
  if (!c) return null
  // The canvas stays full-viewport; its box is the viewport origin.
  const box = s.canvas.getBoundingClientRect()
  return { x: box.left + c.x, y: box.top + c.y, r: c.r }
}

function canvasDisc(s: AdapterState): ScreenCircle | null {
  if (!s.canvas || s.trip || !s.ready || !s.R.sceneEnabled || s.cameraMode === 'map') return null
  const c = screenSource(s)?.getBodyScreen?.()
  return c ? { x: c.x, y: c.y, r: c.r } : null
}

function mapBodyCircle(
  s: AdapterState,
  box: { left: number; top: number; w: number; h: number },
  b: BodyId,
): ScreenCircle | null {
  const m = s.mapApi.layoutFor(box.w, box.h)
  const body = m.layout.bodies.find((x) => x.id === b)
  if (!body || !body.visible) return null
  if (s.mapFly && s.mapApi.flyU() < 0.65) return null
  // Projected layout already includes the 3D camera.
  return { x: box.left + body.x, y: box.top + body.y, r: body.r }
}

function estimateBodyCircle(
  s: AdapterState,
  box: { left: number; top: number; w: number; h: number },
  b: BodyId,
): ScreenCircle | null {
  const sc = framed(s)
  const want = SCENE_OF[b]
  if (want !== sc) return null
  const frac = RADIUS_EST[sc]
  if (frac === null) return null
  const aspect = box.w / box.h
  // Earth is framed off-centre (camera looks at x = 0.62, ~9.4 deg left of the planet).
  const cxFrac = sc === 'tierra' ? 0.5 - 0.5 * (0.1655 / (0.3057 * aspect)) : 0.5
  return {
    x: box.left + cxFrac * box.w + (s.inset.left - s.inset.right) / 2,
    y: box.top + 0.5 * box.h - s.inset.bottom / 2,
    r: frac * box.h,
  }
}

function bodyScreenCircle(s: AdapterState, b: BodyId): ScreenCircle | null {
  const box = s.mapApi.canvasBox()
  if (!box || box.w === 0 || box.h === 0) return null
  // Posters are framed differently from the live camera: no estimate there.
  if (s.trip || !s.ready || !s.R.sceneEnabled) return null
  if (s.cameraMode === 'map') return mapBodyCircle(s, box, b)
  if (typeof screenSource(s)?.getBodyScreen === 'function') {
    return b === s.body ? bodyScreen(s) : null
  }
  return estimateBodyCircle(s, box, b)
}

export function createGeometryApi(s: AdapterState): GeometryApi {
  return {
    bodyScreen: () => bodyScreen(s),
    bodyScreenCircle: (b) => bodyScreenCircle(s, b),
    canvasDisc: () => canvasDisc(s),
  }
}
