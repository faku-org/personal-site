// HDR crossfade between two scene targets (alpha = haze mask is mixed too).
struct Blend { t: f32 }
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> blend: Blend;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ca = textureSampleLevel(a, samp, uv, 0.0);
  let cb = textureSampleLevel(b, samp, uv, 0.0);
  return mix(ca, cb, blend.t);
}
