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
//  - the FTL warp-bubble wall (kind 3): a deliberate screen-space resampling of
//    the frame, the one case where resampling is the intent. The wall sits just
//    outside the frame edge: only the outer ~20 % of the image is bent (light
//    from further in is stretched outward, growing toward the corners, no ring
//    anywhere in the middle), with R/G/B displaced slightly differently
//    (<= 1.5 px total split) and a faint glow where the wall comes into frame.
//    warpC.w = 0 disables it (identity).
//
// warpC = (unused, unused, unused, kind: 0 none, 3 warp bubble);
// warpP = (strength 0..1, edge start (see edgeQ), unused, chroma uv).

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

// No geometric warp outside the bubble wall; kept as the identity hook.
fn warpUv(uv: vec2f) -> vec2f {
  return uv;
}

// Edge coordinate: 1 at the middle of every frame edge, 0 at the centre, ~1.19
// at the corners (quartic norm of the uv in -1..1: a rounded box, aspect-free).
fn edgeQ(uv: vec2f) -> f32 {
  let n = (uv - 0.5) * 2.0;
  let a = n * n;
  return sqrt(sqrt(dot(a, a)));
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var col: vec3f;
  if (params.warpC.w > 0.5 && params.warpP.x > 0.0) {
    let aspect = params.aspect;
    let dIso = (uv - vec2f(0.5)) * vec2f(aspect, 1.0);
    let r = length(dIso);
    let radialUv = (dIso / max(r, 1e-5)) * vec2f(1.0 / aspect, 1.0);
    let q = edgeQ(uv);
    let w = smoothstep(params.warpP.y, 1.19, q);
    // Sample from further in: the edge stretches outward, more toward the
    // corners (displacement <= ~7 % of the height, smooth, never folds).
    let disp = -radialUv * (params.warpP.x * 0.07 * w * w);
    let chroma = radialUv * (params.warpP.w * w);
    col = vec3f(
      textureSampleLevel(scene, samp, uv + disp + chroma, 0.0).r,
      textureSampleLevel(scene, samp, uv + disp, 0.0).g,
      textureSampleLevel(scene, samp, uv + disp - chroma, 0.0).b,
    );
    col = col + vec3f(0.42, 0.68, 1.0) * (w * w * w * params.warpP.x * 0.06);
  } else {
    col = textureSampleLevel(scene, samp, warpUv(uv), 0.0).rgb;
  }
  if (params.burst > 0.0) {
    let r = length((uv - 0.5) * vec2f(params.aspect, 1.0));
    col = col + vec3f(0.80, 0.92, 1.0) * params.burst * (45.0 * exp(-r * r / 0.003) + 0.5 * exp(-r * r / 0.05));
  }
  return vec4f(col, 1.0);
}
