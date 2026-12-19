// What the host type-checks against (`@site/scene/api`, "types" condition). The host's compiler stops
// here and never reads the renderer or its WGSL. `index.ts` is checked against this file in the
// scene's own build (see the assertion at its end), so the two cannot drift. `SceneController` (with
// `bodyScreen`, the per-frame projection of the framed body) comes from `contract.ts`.
// `setViewInset` is a principal-point (off-axis) camera offset, not a canvas transform: the canvas stays
// full-viewport, the body is centred in the free area and framed to fit it (240 ms eased, cut under
// reduced motion). `skipTravel` also skips an active arrival approach; `approach` events report it.
// `zoomBy(factor)` zooms the orbit camera (same damped path as wheel/pinch/keyboard, clamped to the
// scene's close limit); it is a no-op without a live scene.

import type { SceneController, SceneControllerOptions } from './contract'

export * from './contract'
export {
  GLOW_MAX,
  GLOW_MIN,
  MOTION_MODES,
  QUALITY_CHOICES,
  TIERS,
  TIER_TABLE,
  type MotionMode,
  type QualityChoice,
  type Tier,
} from '../settings/schema'
export { STORAGE_KEY } from '../settings/store'

/** Create the controller. Cheap: WebGPU starts in `init(canvas)`. */
export declare function createSceneController(opts?: SceneControllerOptions): SceneController
