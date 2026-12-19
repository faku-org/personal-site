// Bloom upsample: 3x3 tent filter on the coarser level, added to the current
// downsample level. Accumulating every level gives the wide, soft,
// energy-conserving PSF (the composite divides by the level count).

struct Params {
  texel: vec2f, // coarse (low) texel size
  radius: f32,
  weight: f32,  // weight of this level's own downsample
}
@group(0) @binding(0) var low: texture_2d<f32>;
@group(0) @binding(1) var cur: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> params: Params;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let o = params.texel * params.radius;
  var t = textureSampleLevel(low, samp, uv, 0.0).rgb * 4.0;
  t = t + (textureSampleLevel(low, samp, uv + vec2f(-o.x, 0.0), 0.0).rgb +
    textureSampleLevel(low, samp, uv + vec2f(o.x, 0.0), 0.0).rgb +
    textureSampleLevel(low, samp, uv + vec2f(0.0, -o.y), 0.0).rgb +
    textureSampleLevel(low, samp, uv + vec2f(0.0, o.y), 0.0).rgb) * 2.0;
  t = t + textureSampleLevel(low, samp, uv + vec2f(-o.x, -o.y), 0.0).rgb +
    textureSampleLevel(low, samp, uv + vec2f(o.x, -o.y), 0.0).rgb +
    textureSampleLevel(low, samp, uv + vec2f(-o.x, o.y), 0.0).rgb +
    textureSampleLevel(low, samp, uv + vec2f(o.x, o.y), 0.0).rgb;
  let c = textureSampleLevel(cur, samp, uv, 0.0).rgb;
  return vec4f(c * params.weight + t / 16.0, 1.0);
}
