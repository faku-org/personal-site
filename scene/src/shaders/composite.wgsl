// Final pass: FTL warp-bubble edge blur (mip/separable blur mixed in only
// toward the screen edges; the centre stays sharp), energy-conserving bloom
// mix, lens response (soft veiling glare + restrained 6-spike diffraction
// starburst at the light source, which may sit off screen), exposure, filmic
// tonemap (AgX by default, ACES fitted optional), display encoding, dither.

import { hash1 } from "@vgpu/wgsl-std/hash";

struct Params {
  aspect: f32,
  bloom: f32,
  exposure: f32,
  flash: f32,
  edgeBlur: f32,    // strength 0..1 of the edge-masked blurred mix (velocity-scaled)
  edgeStart: f32,   // edge coordinate (edgeQ) where the blur starts; full strength at the corners
  time: f32,
  pad: f32,
  glare: vec4f,     // xy = source in uv (may be outside 0..1), z = veiling, w = starburst
  glareTint: vec4f, // rgb tint, w = spike length (uv units)
  tonemap: f32,     // 0 = AgX, 1 = ACES fitted
  saturation: f32,
  bloomNorm: f32,
  veilR: f32,
}
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var bloomTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> params: Params;
@group(0) @binding(4) var blurTex: texture_2d<f32>;

// --- AgX (Sobotka), minimal polynomial fit (Wrensch). Output is display-encoded.
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

fn agx(c: vec3f) -> vec3f {
  let m = mat3x3f(
    vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
    vec3f(0.0784335999999992, 0.878468636469772, 0.0784336),
    vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104),
  );
  let minEv = -12.47393;
  let maxEv = 4.026069;
  var v = m * c;
  v = clamp(log2(max(v, vec3f(1e-10))), vec3f(minEv), vec3f(maxEv));
  v = (v - minEv) / (maxEv - minEv);
  v = agxContrast(v);
  let inv = mat3x3f(
    vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
    vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
    vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116),
  );
  return clamp(inv * v, vec3f(0.0), vec3f(1.0));
}

// --- ACES fitted (Hill). Output linear, needs sRGB encoding.
fn aces(c: vec3f) -> vec3f {
  let i = vec3f(
    dot(c, vec3f(0.59719, 0.35458, 0.04823)),
    dot(c, vec3f(0.07600, 0.90834, 0.01566)),
    dot(c, vec3f(0.02840, 0.13383, 0.83777)),
  );
  let a = i * (i + 0.0245786) - 0.000090537;
  let b = i * (0.983729 * i + 0.4329510) + 0.238081;
  let r = a / b;
  let o = vec3f(
    dot(r, vec3f(1.60475, -0.53108, -0.07367)),
    dot(r, vec3f(-0.10208, 1.10813, -0.00605)),
    dot(r, vec3f(-0.00327, -0.07276, 1.07602)),
  );
  return clamp(o, vec3f(0.0), vec3f(1.0));
}

fn linToSrgb(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn sampleHdr(uv: vec2f) -> vec3f {
  let s = textureSampleLevel(scene, samp, uv, 0.0).rgb;
  let b = textureSampleLevel(bloomTex, samp, uv, 0.0).rgb * params.bloomNorm;
  return mix(s, b, params.bloom);
}

fn sampleHdrBlur(uv: vec2f) -> vec3f {
  let s = textureSampleLevel(blurTex, samp, uv, 0.0).rgb;
  let b = textureSampleLevel(bloomTex, samp, uv, 0.0).rgb * params.bloomNorm;
  return mix(s, b, params.bloom);
}

fn starburst(uv: vec2f) -> vec3f {
  let d = (uv - params.glare.xy) * vec2f(params.aspect, 1.0);
  let r2 = dot(d, d);
  // Veiling glare: wide, soft 1/r^2-like halo (scatter in the optics).
  let k = params.veilR * params.veilR;
  var o = params.glareTint.rgb * params.glare.z * (k / (r2 + k) + 0.15 * exp(-sqrt(r2) * 3.0 * 0.04 / params.veilR));
  if (params.glare.w > 0.0) {
    // Hexagonal aperture -> 6 spikes (3 axes). Length scales with wavelength.
    var spikes = vec3f(0.0);
    let len = params.glareTint.w;
    for (var k = 0; k < 3; k = k + 1) {
      let a = 0.26 + f32(k) * 1.0471976;
      let dir = vec2f(cos(a), sin(a));
      let along = abs(dot(d, dir));
      let perp = abs(dot(d, vec2f(-dir.y, dir.x)));
      let w = 0.0008 + along * 0.004;
      let prof = exp(-pow(perp / w, 2.0));
      let lens = vec3f(1.12, 1.0, 0.86) * len;
      let q = along / lens;
      spikes = spikes + prof * exp(-q * q) / (1.0 + along * 25.0);
    }
    o = o + params.glareTint.rgb * spikes * params.glare.w;
  }
  return o;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let c0 = vec2f(0.5, 0.5);
  let d = (uv - c0) * vec2f(params.aspect, 1.0);
  let r2 = dot(d, d);
  var col = sampleHdr(uv);
  if (params.edgeBlur > 0.0) {
    // Rounded-box edge coordinate: 1 mid-edge, ~1.19 at the corners, so the
    // blur only touches the outer ~20 % and keeps growing toward the corners.
    let n = (uv - c0) * 2.0;
    let n2 = n * n;
    let q = sqrt(sqrt(dot(n2, n2)));
    let mask = min(smoothstep(params.edgeStart, 1.19, q) * params.edgeBlur, 1.0);
    if (mask > 0.0) {
      col = mix(col, sampleHdrBlur(uv), mask);
    }
  }

  col = col + starburst(uv);
  col = col * params.exposure;
  // Exit flash residue: gentle, centre-weighted (the HDR burst lives in the haze pass).
  let vign = 1.0 - smoothstep(0.2, 1.1, sqrt(r2));
  col = col + vec3f(0.85, 0.95, 1.0) * params.flash * vign;
  col = max(col, vec3f(0.0));

  // Both curves are evaluated so a crossfade between scenes with different
  // operators stays continuous.
  var o = mix(agx(col), linToSrgb(aces(col)), clamp(params.tonemap, 0.0, 1.0));
  let l = dot(o, vec3f(0.2126, 0.7152, 0.0722));
  o = clamp(mix(vec3f(l), o, params.saturation), vec3f(0.0), vec3f(1.0));
  let dither = (hash1(dot(uv, vec2f(1913.1, 1279.7)) + fract(params.time)) - 0.5) / 255.0;
  return vec4f(clamp(o + dither, vec3f(0.0), vec3f(1.0)), 1.0);
}
