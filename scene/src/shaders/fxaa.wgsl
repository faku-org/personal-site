// Cheap FXAA 3.11-style post pass on the display-encoded LDR frame (after
// tonemap/composite). Luma gradient selects the edge direction, then four
// bilinear taps along it blend the staircase; high-contrast edges only.

struct Params {
  texel: vec2f, // 1 / resolution
  threshold: f32,
  pad: f32,
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: Params;

fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.299, 0.587, 0.114));
}

fn tap(uv: vec2f) -> vec3f {
  return textureSampleLevel(src, samp, uv, 0.0).rgb;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let t = params.texel;
  let cM = tap(uv);
  let lM = luma(cM);
  let lNW = luma(tap(uv + vec2f(-t.x, -t.y)));
  let lNE = luma(tap(uv + vec2f(t.x, -t.y)));
  let lSW = luma(tap(uv + vec2f(-t.x, t.y)));
  let lSE = luma(tap(uv + vec2f(t.x, t.y)));
  let lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  let lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  let range = lMax - lMin;
  if (range < max(params.threshold, lMax * 0.125)) {
    return vec4f(cM, 1.0);
  }
  // Gradient rotated onto the edge direction, then normalised and clamped.
  var dir = vec2f(
    -((lNW + lNE) - (lSW + lSE)),
    (lNW + lSW) - (lNE + lSE),
  );
  let dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
  let rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcp, vec2f(-8.0), vec2f(8.0)) * t;
  let rgbA = 0.5 * (tap(uv + dir * (1.0 / 6.0)) + tap(uv - dir * (1.0 / 6.0)));
  let rgbB = rgbA * 0.5 + 0.25 * (tap(uv + dir * 0.5) + tap(uv - dir * 0.5));
  let lB = luma(rgbB);
  let out = select(rgbB, rgbA, lB < lMin || lB > lMax);
  return vec4f(out, 1.0);
}
