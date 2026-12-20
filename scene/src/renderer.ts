// Scene renderer shared by the browser (vgpu) and the Node bake (vgpu/node).
// It only receives the vgpu API surface + prepared shaders, so both runtimes
// execute exactly the same WGSL.
//
// Pipeline per frame:
//   scene(s) -> rgba16float HDR (alpha is legacy, ignored). Background lensing/refraction is per ray in the scene shaders.
//   [crossfade]  -> haze (FTL exit burst + reserved warp-bubble slot; no atmospheric/gravity resampling)
//   -> bloom: N-level (RenderConfig.bloomMips) 13-tap downsample (Karis on the first) + tent upsample
//   -> composite: bloom mix, lens glare/starburst, exposure, AgX, dither.
//
// Implementation is split by concern under renderer-*.ts; this module keeps the public surface.

export * from './renderer-types'
export * from './renderer-assets'
export * from './renderer-look'
export * from './renderer-planets'
export * from './renderer-api'
export { PLANET_BODY, PLANET_DIST, SUN } from './camera-scenes'
export { packEarth, packGrey } from './texpack'
