// Shared renderer constants (formats, particle allocations, post-process knobs).
import { BASE_FTL, MAX_PARTICLE_SCALE } from './settings/schema'

export const HDR = 'rgba16float' as const
export const CLEAR = [0, 0, 0, 0] as const
// Einstein angle (rad) of the per-ray point-mass lens in pulsar.wgsl/pulsarlines.wgsl;
// scaled by sqrt(cfg.hazeStrength) so 0 = no lensing (theta_E^2 is what deflects).
export const PULSAR_THETA_E = 0.06
// FTL edge coordinate (1 = middle of a frame edge, ~1.19 = corner) where the warp
// bubble wall starts to bend and blur the image: the outer ~20 % of the frame.
export const FTL_EDGE_START = 0.8
// Tap spacing (texels) of the edge blur: sigma ~3 px x stride.
export const FTL_BLUR_STRIDE = 1.7
export const FTL_STARS = Math.ceil(BASE_FTL * MAX_PARTICLE_SCALE) // allocation size
export const CME_DUR = 11
