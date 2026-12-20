// Body -> scene/poster stem mapping shared by the controller and its asset table.
import { BODY_IDS, type BodyId } from './contract'
import type { SceneId } from '../renderer'

export const SCENE_OF = Object.fromEntries(
  BODY_IDS.map((b) => [b, b === 'salto' ? 'ftl' : b]),
) as Record<BodyId, SceneId>
