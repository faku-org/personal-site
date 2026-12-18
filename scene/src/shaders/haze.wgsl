// Screen-space pass between the scene and the bloom pyramid. It no longer
// does any atmospheric or gravitational lensing: resampling the finished frame
// bends the foreground too (the pulsar's magnetic field lines kinked next to
// the star) and doubles per-ray lensing. All background lensing/refraction is
// now per ray in the scene shaders, by deflecting the ray before it samples
// the background (starfield, Sun disc, glare):
//   - pulsar.wgsl / pulsarlines.wgsl: point-mass deflection thetaE^2/theta,
//   - planets.wgsl / earth.wgsl: limbRefract() in common.wgsl.
// cfg.hazeStrength is the global multiplier of those (0 = none).
//
// What stays here:
//  - the FTL exit burst (so it blooms),
//  - a reserved, UNIMPLEMENTED warp-bubble lens slot (warpC / warpP): the
//    future FTL warp bubble is a deliberate screen-space distortion of the whole
//    frame, the one case where resampling is the intent. `warpUv` is the hook;
//    while warpC.w = 0 it is the identity.
//
// warpC = (centre uv, radius in uv-y units, kind: 0 none, 3 warp bubble (reserved));
// warpP = (strength, aux, aux, aux).

struct Params {
  time: f32,
  aspect: f32,
  burst: f32,
  pad: f32,
  warpC: vec4f,
  warpP: vec4f,
}
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: Params;

// Reserved: warp bubble (kind 3). Not implemented; identity for now.
fn warpUv(uv: vec2f) -> vec2f {
  return uv;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var col = textureSampleLevel(scene, samp, warpUv(uv), 0.0).rgb;
  if (params.burst > 0.0) {
    let r = length((uv - 0.5) * vec2f(params.aspect, 1.0));
    col = col + vec3f(0.80, 0.92, 1.0) * params.burst * (45.0 * exp(-r * r / 0.003) + 0.5 * exp(-r * r / 0.05));
  }
  return vec4f(col, 1.0);
}
