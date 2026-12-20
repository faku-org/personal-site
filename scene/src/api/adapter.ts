// SceneController over the CURRENT renderer (one full-screen body per frame, crossfades and an FTL
// tunnel between them). Same orchestration as main.ts (the debug page), without its DOM HUD.
//
// Real today: init / fallback, setBody, travelTo (FTL with a held cruise so the host can show the
// destination's stories), arrive (first-load FTL exit), skipTravel, settings + auto quality, pause,
// posters, stats.
// Orbit camera: pointer/touch drag + wheel/pinch zoom around the current body (per-scene damped orbit,
// idle return to the slow drift). Arrival approach paths play after the FTL transit ends (or `arrive`):
// spline fly-around for planets/Earth/moon, drop from above for the Sun; both skippable.
// STUB (approximated until the renderer grows a solar-system scene, see docs/scene-architecture.md):
// - `map` camera renders the Sun.
// - `bodyScreen` / `bodyScreenCircle` use the renderer's projection (`getBodyScreen`) when the renderer has
//   it, and a per-body estimate of the framed body otherwise.
// - `pick` hits only the framed body.
// `setViewInset` moves the camera's principal point (off-axis projection, canvas stays full-viewport) and
// scales the framing so the body fits the free area; inset changes animate over 240 ms.
//
// The state lives in adapter-state.ts; map, orbit, trip, render, geometry and public methods live in
// their own adapter-* modules.

import { createAdapterState } from './adapter-state'
import { createMapApi } from './adapter-map'
import { createOrbitApi } from './adapter-orbit'
import { createTripApi } from './adapter-trip'
import { createRenderApi } from './adapter-render'
import { createGeometryApi } from './adapter-geometry'
import { createController } from './adapter-controller'
import type { SceneController, SceneControllerOptions } from './contract'

export function createSceneController(opts: SceneControllerOptions = {}): SceneController {
  const state = createAdapterState(opts)
  state.mapApi = createMapApi(state)
  state.orbitApi = createOrbitApi(state)
  state.tripApi = createTripApi(state)
  state.renderApi = createRenderApi(state)
  state.geometryApi = createGeometryApi(state)
  state.controller = createController(state)
  state.unsubscribeStore = state.store.subscribe(() => state.renderApi.applyState())
  return state.controller
}
