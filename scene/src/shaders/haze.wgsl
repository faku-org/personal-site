// Heat haze: screen-space refraction. The scene's alpha channel is a haze mask
// written by the scene passes (annulus around the Sun, prominences, pulsar
// magnetosphere). The background is resampled through an animated, curl-like
// noise offset scaled by that mask, so the air around the star shimmers.
// Also injects the FTL exit burst in HDR so it blooms.

import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";

struct Params {
  time: f32,
  strength: f32,
  aspect: f32,
  burst: f32,
}
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: Params;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSampleLevel(scene, samp, uv, 0.0);
  var col = base.rgb;
  let mask = clamp(base.a, 0.0, 1.5);
  if (mask > 0.002 && params.strength > 0.0) {
    let p = vec2f(uv.x * params.aspect, uv.y);
    let t = params.time;
    // Two scales: fine fast shimmer riding on slower rolling cells (rising air).
    // Three octaves: fine fast boil, mid rolling cells, coarse slow billow.
    // All advect upward (rising air) with different speeds.
    let q = vec3f(p * 46.0 + vec2f(0.0, t * 1.7), t * 0.9);
    let q2 = vec3f(p * 13.0 + vec2f(0.0, t * 0.55), t * 0.35 + 4.0);
    let q3 = vec3f(p * 4.5 + vec2f(0.0, t * 0.20), t * 0.16 + 9.0);
    let off = vec2f(perlin3d(q), perlin3d(q + vec3f(13.1, 7.3, 2.9))) +
      0.95 * vec2f(perlin3d(q2), perlin3d(q2 + vec3f(5.7, 1.1, 9.4))) +
      1.45 * vec2f(perlin3d(q3), perlin3d(q3 + vec3f(3.3, 8.2, 1.7)));
    let d = off * params.strength * mask * vec2f(1.0 / params.aspect, 1.0);
    let s = textureSampleLevel(scene, samp, uv + d, 0.0).rgb;
    let s2 = textureSampleLevel(scene, samp, uv + d * 0.55, 0.0).rgb;
    col = mix(s, s2, 0.5);
  }
  if (params.burst > 0.0) {
    let r = length((uv - 0.5) * vec2f(params.aspect, 1.0));
    col = col + vec3f(0.80, 0.92, 1.0) * params.burst * (45.0 * exp(-r * r / 0.003) + 0.5 * exp(-r * r / 0.05));
  }
  return vec4f(col, 1.0);
}
