// The boundary between the site (React) and the WebGPU scene.
//
// Types and plain constants only: no DOM, no vgpu, no renderer. The host type-checks against this file (through
// `public.d.ts`) and never sees the renderer, so the renderer and its WGSL can change freely as long
// as this contract holds. `index.ts` is the runtime entry; `adapter.ts` implements the contract over
// the current one-body-per-frame renderer. Everything marked STUB is accepted by the contract but
// only approximated until the renderer supports it (see docs/scene-architecture.md).

import type { Resolved } from '../settings/apply'
import type { Settings, SystemPrefs } from '../settings/schema'
import type { DeepPartial } from '../settings/store'

export * from './contract-bodies'
export * from './contract-events'
export * from './contract-controller'

export type { Resolved, Settings, SystemPrefs, DeepPartial }
