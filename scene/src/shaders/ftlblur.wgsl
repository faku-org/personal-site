// Separable 5-tap Gaussian blur used by the FTL warp-bubble edge blur.
// Run twice (horizontal into blurA, vertical into blurB); the composite pass
// mixes it over the sharp frame only toward the screen edges, so the centre
// stays sharp. The targets can be half resolution on the Baja tier.

struct Params {
  texel: vec2f,
  dir: vec2f,
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: Params;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = params.texel * params.dir;
  // Linear-sampling 5-tap Gaussian (sigma ~ 2 texels).
  var c = textureSampleLevel(src, samp, uv, 0.0).rgb * 0.2270270270;
  c = c + textureSampleLevel(src, samp, uv + d * 1.3846153846, 0.0).rgb * 0.3162162162;
  c = c + textureSampleLevel(src, samp, uv - d * 1.3846153846, 0.0).rgb * 0.3162162162;
  c = c + textureSampleLevel(src, samp, uv + d * 3.2307692308, 0.0).rgb * 0.0702702703;
  c = c + textureSampleLevel(src, samp, uv - d * 3.2307692308, 0.0).rgb * 0.0702702703;
  return vec4f(c, 1.0);
}
