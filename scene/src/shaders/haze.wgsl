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
//  - the FTL warp-bubble lens ring (kind 3): a deliberate screen-space
//    resampling of the frame, the one case where resampling is the intent.
//    A thin Einstein-ring-like shell near the bubble wall bends light radially;
//    R/G/B sample slightly different displacements (<= 1.5 px total split).
//    warpC.w = 0 disables it (identity).
//
// warpC = (centre uv, aux, kind: 0 none, 3 warp bubble);
// warpP = (strength 0..1, ring radius in iso uv-y units, ring width, chroma uv).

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

// No geometric warp outside the ring; kept as the identity hook.
fn warpUv(uv: vec2f) -> vec2f {
  return uv;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var col: vec3f;
  if (params.warpC.w > 0.5 && params.warpP.x > 0.0) {
    let aspect = params.aspect;
    let dIso = (uv - params.warpC.xy) * vec2f(aspect, 1.0);
    let r = length(dIso);
    let r0 = params.warpP.y;
    let w = max(params.warpP.z, 1e-4);
    let band = exp(-pow((r - r0) / w, 2.0));
    let radialUv = (dIso / max(r, 1e-5)) * vec2f(1.0 / aspect, 1.0);
    // Bend light from just inside the bubble wall into the thin shell (inward
    // sample = compressed ring), with a faint wall glow so the shell reads
    // against the emptied edges.
    let disp = -radialUv * (params.warpP.x * 0.05 * band);
    let chroma = radialUv * (params.warpP.w * band);
    col = vec3f(
      textureSampleLevel(scene, samp, uv + disp + chroma, 0.0).r,
      textureSampleLevel(scene, samp, uv + disp, 0.0).g,
      textureSampleLevel(scene, samp, uv + disp - chroma, 0.0).b,
    );
    col = col + vec3f(0.42, 0.68, 1.0) * (band * params.warpP.x * 0.13);
  } else {
    col = textureSampleLevel(scene, samp, warpUv(uv), 0.0).rgb;
  }
  if (params.burst > 0.0) {
    let r = length((uv - 0.5) * vec2f(params.aspect, 1.0));
    col = col + vec3f(0.80, 0.92, 1.0) * params.burst * (45.0 * exp(-r * r / 0.003) + 0.5 * exp(-r * r / 0.05));
  }
  return vec4f(col, 1.0);
}
