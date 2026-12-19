// Separable 13-tap Gaussian (sigma ~3 px) used by the FTL warp-bubble edge blur,
// as 7 linear fetches. Run twice (horizontal into blurA, vertical into blurB);
// the composite pass mixes it over the sharp frame only toward the screen
// edges and corners, so the centre stays sharp. The targets can be half
// resolution on the Baja tier: `dir` is then scaled by 0.5 so the kernel keeps
// the same size in screen pixels. The caller can also widen the taps
// (dir > 1 texel): the content is smooth streaks, so spacing up to ~2 px is fine.

struct Params {
  texel: vec2f,
  dir: vec2f,
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: Params;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = params.texel * params.dir;
  var c = textureSampleLevel(src, samp, uv, 0.0).rgb * 0.1370228165;
  c = c + (textureSampleLevel(src, samp, uv + d * 1.4584295, 0.0).rgb +
    textureSampleLevel(src, samp, uv - d * 1.4584295, 0.0).rgb) * 0.2393373249;
  c = c + (textureSampleLevel(src, samp, uv + d * 3.4039848, 0.0).rgb +
    textureSampleLevel(src, samp, uv - d * 3.4039848, 0.0).rgb) * 0.1394403033;
  c = c + (textureSampleLevel(src, samp, uv + d * 5.3518058, 0.0).rgb +
    textureSampleLevel(src, samp, uv - d * 5.3518058, 0.0).rgb) * 0.0527109636;
  return vec4f(c, 1.0);
}
