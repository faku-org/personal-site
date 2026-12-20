// Runtime entry of `@site/scene/api` (what the bundler loads). Types: `public.d.ts`.

import { createSceneController } from './adapter'
import type * as Public from './public'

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
export { createSceneController }

// The declaration the host sees must match the implementation.
const _matchesPublic: typeof Public.createSceneController = createSceneController
void _matchesPublic
