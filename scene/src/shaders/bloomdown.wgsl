// Bloom downsample (Jimenez, "Next Generation Post Processing in Call of
// Duty: Advanced Warfare", 2014): 13-tap filter built from five overlapping
// 4-tap boxes. The first downsample uses the Karis average (each box weighted
// by 1 / (1 + luma)) to kill fireflies from tiny ultra-bright pixels.

struct Params {
  texel: vec2f, // source texel size
  karis: f32,
  pad: f32,
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: Params;

fn s(uv: vec2f, o: vec2f) -> vec3f {
  let c = textureSampleLevel(src, samp, uv + o * params.texel, 0.0).rgb;
  // Guard against NaN/inf from the scene.
  return clamp(select(c, vec3f(0.0), c != c), vec3f(0.0), vec3f(60000.0));
}

fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn kw(c: vec3f) -> f32 {
  return 1.0 / (1.0 + luma(c));
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let a = s(uv, vec2f(-2.0, -2.0));
  let b = s(uv, vec2f(0.0, -2.0));
  let c = s(uv, vec2f(2.0, -2.0));
  let d = s(uv, vec2f(-2.0, 0.0));
  let e = s(uv, vec2f(0.0, 0.0));
  let f = s(uv, vec2f(2.0, 0.0));
  let g = s(uv, vec2f(-2.0, 2.0));
  let h = s(uv, vec2f(0.0, 2.0));
  let i = s(uv, vec2f(2.0, 2.0));
  let j = s(uv, vec2f(-1.0, -1.0));
  let k = s(uv, vec2f(1.0, -1.0));
  let l = s(uv, vec2f(-1.0, 1.0));
  let m = s(uv, vec2f(1.0, 1.0));

  var o: vec3f;
  if (params.karis > 0.5) {
    let g0 = (j + k + l + m) * 0.25;
    let g1 = (a + b + d + e) * 0.25;
    let g2 = (b + c + e + f) * 0.25;
    let g3 = (d + e + g + h) * 0.25;
    let g4 = (e + f + h + i) * 0.25;
    let w0 = 0.5 * kw(g0);
    let w1 = 0.125 * kw(g1);
    let w2 = 0.125 * kw(g2);
    let w3 = 0.125 * kw(g3);
    let w4 = 0.125 * kw(g4);
    o = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
  } else {
    o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  return vec4f(o, 1.0);
}
