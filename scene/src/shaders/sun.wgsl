// Sol: analytic sphere. Photosphere = domain-warped fBm granulation that
// boils (two phases crossfaded), supergranular facular network, sunspot groups
// (umbra + filamentary penumbra), limb darkening I(mu) = 1 - u(1 - mu) with a
// temperature drop toward the limb, a spicule chromosphere and a short
// raymarched corona (Baumbach density + radial streamers). HDR output; alpha
// carries the heat-haze mask for the post pass.

import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { hash1 } from "@vgpu/wgsl-std/hash";
import { galaxySky, rotY, blackbodyWB, fbm3 } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  tanHalf: f32,
  dist: f32,
  spin: f32,
  flash: f32,
  white: f32,
  radiance: f32,
  flashDir: vec4f,
  quality: vec4f, // x = corona raymarch steps
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  lens: vec4f, // xy = principal-point offset (NDC)
  // 0 = scene; >= 1 = system-map layer tile (transparent over black, premultiplied output). Past 1 it
  // is the focused body's tile: 1 + focus weight, the corona fades from the map's soft halo into the
  // scene's.
  layer: f32,
}
@group(0) @binding(0) var<uniform> params: Params;

// Sunspot groups over the whole sphere (CPU-seeded list, evolved in-shader).
struct Spot {
  posRad: vec4f, // xyz unit centre (sun frame), w angular radius (rad)
  info: vec4f,   // x umbra ratio, y lifetime period (s), z phase, w seed
}
@group(0) @binding(1) var<storage, read> spotsBuf: array<Spot>;
@group(0) @binding(2) var skyTex: texture_2d<f32>;
@group(0) @binding(3) var skySamp: sampler;
const SPOT_N: i32 = 32;

const PI: f32 = 3.14159265;
const LIMB_U: f32 = 0.6;
// Colour grade: temperatures are scaled before the blackbody lookup so the
// 5800 K photosphere reads golden-orange (SDO HMI / filtered look) instead of
// the physically correct near-white; relative temperature contrasts are kept.
const GRADE: f32 = 0.6;
fn tint(T: f32) -> vec3f {
  return blackbodyWB(T * GRADE, params.white);
}

// Returns (intensity multiplier, temperature offset K).
fn sunspots(q: vec3f, t: f32) -> vec3f {
  var mult = 1.0;
  var dT = 0.0;
  var facRing = 0.0;
  for (var i = 0; i < SPOT_N; i = i + 1) {
    let sp = spotsBuf[i];
    // Slow evolution: each spot grows and decays over its own lifetime.
    let age = fract(t / sp.info.y + sp.info.z);
    let env = pow(max(sin(PI * age), 0.0), 0.75);
    if (env < 0.04) {
      continue;
    }
    let c = normalize(sp.posRad.xyz);
    let rad = sp.posRad.w * (0.35 + 0.65 * env);
    // Chord approximation of the angular distance (spots are small).
    let d2 = max(1.0 - dot(q, c), 0.0);
    let ang = sqrt(2.0 * d2);
    let r0 = ang / rad;
    if (r0 > 2.2) {
      continue;
    }
    let sd = sp.info.w * 17.0;
    let e1 = normalize(cross(c, vec3f(0.0, 1.0, 0.001)));
    let e2 = cross(c, e1);
    let a = atan2(dot(q, e2), dot(q, e1));
    let edge = 0.16 * perlin3d(vec3f(cos(a), sin(a), sd) * 3.0);
    let r = r0 * (1.0 + edge);
    let ur = sp.info.x;
    // Penumbra filaments: radial streaks.
    let fil = perlin3d(vec3f(cos(a) * 14.0, sin(a) * 14.0, r * 2.5 + sd));
    let fil2 = perlin3d(vec3f(cos(a) * 31.0, sin(a) * 31.0, r * 4.0 + sd * 0.7));
    let streak = clamp(0.5 + 1.3 * fil + 0.7 * fil2, 0.0, 1.0);
    let pen = 1.0 - smoothstep(ur + 0.42, 1.04, r);
    let umb = 1.0 - smoothstep(ur - 0.10, ur + 0.06, r * (1.0 + 0.25 * fil2));
    let penI = mix(0.50, 0.86, streak);
    var m = mix(1.0, penI, pen);
    m = mix(m, 0.10, umb);
    mult = min(mult, mix(1.0, m, env));
    dT = min(dT, (-800.0 * pen - 1300.0 * umb) * env);
    // Facular ring: bright plage hugging the penumbra.
    facRing = max(facRing, env * smoothstep(1.02, 1.25, r) * (1.0 - smoothstep(1.6, 2.2, r)));
  }
  return vec3f(mult, dT, facRing);
}

// Granulation: warped fBm, two phases crossfaded so cells grow, fade and are
// replaced (boiling) without any visible lattice.
fn granulation(q: vec3f, t: f32) -> f32 {
  // Slowly evolving warp field at mesogranular scale.
  let wq = q * 9.0 + vec3f(0.0, 0.0, t * 0.14);
  let warp = vec3f(perlin3d(wq), perlin3d(wq + vec3f(5.2, 1.3, 7.9)), perlin3d(wq + vec3f(9.1, 4.4, 2.6)));
  let p = q * 120.0 + warp * 6.5;
  let period = 6.5;
  let ph = t / period;
  let la = fract(ph);
  let lb = fract(ph + 0.5);
  let wA = sin(PI * la);
  let wB = sin(PI * lb);
  let ia = floor(ph);
  let ib = floor(ph + 0.5);
  let oA = vec3f(hash1(ia), hash1(ia + 3.1), hash1(ia + 7.7)) * 50.0;
  let oB = vec3f(hash1(ib + 11.0), hash1(ib + 13.1), hash1(ib + 17.7)) * 50.0;
  // Each phase: a granule field plus a finer octave. The sample point expands
  // a little during the phase so cells swell before fading.
  let gA = perlin3d((p + oA) * (1.0 - 0.06 * la)) + 0.42 * perlin3d((p + oA) * 2.1);
  let gB = perlin3d((p + oB) * (1.0 - 0.06 * lb)) + 0.42 * perlin3d((p + oB) * 2.1);
  let g = (gA * wA + gB * wB) / sqrt(wA * wA + wB * wB);
  // Bright convex granules, narrow dark intergranular lanes.
  let cell = smoothstep(-0.42, 0.30, g);
  return mix(0.70, 1.12, cell);
}

fn photosphere(n: vec3f, mu: f32, t: f32) -> vec3f {
  let q = rotY(n, -params.spin);
  // Boiling surface warp: an animated, tangent-projected displacement field
  // sampled over the whole face, so granulation boundaries crawl and distort,
  // facular lanes wobble and spot edges shimmer (smaller dose for spots, so
  // they stay rooted while their outlines boil).
  let bq = q * 6.0 + vec3f(0.0, 0.0, t * 0.45);
  let boil = vec3f(
    perlin3d(bq),
    perlin3d(bq + vec3f(5.2, 1.3, 7.9) + vec3f(0.0, 0.0, t * 0.13)),
    perlin3d(bq + vec3f(9.1, 4.4, 2.6) + vec3f(0.0, 0.0, t * 0.21)),
  );
  let boilTan = boil - q * dot(boil, q);
  let qw = normalize(q + boilTan * 0.020);
  var I = granulation(qw, t);

  // Supergranulation: faint large cells plus a bright facular network along
  // their borders that only shows near the limb (faculae).
  let sg = fbm3(qw * 7.0 + vec3f(0.0, t * 0.004, 0.0), 2);
  I = I * (1.0 + 0.04 * sg);
  let net = 1.0 - abs(perlin3d(qw * 15.0 + vec3f(sg * 0.6, t * 0.05, 0.0)));
  let plage = smoothstep(0.1, 0.6, fbm3(qw * 3.0 + vec3f(2.0, 5.0, 1.0), 3));
  let fac = pow(net, 12.0) * (0.3 + 1.0 * plage) * pow(1.0 - mu, 2.2);
  I = I + 0.6 * fac;

  let sp = sunspots(normalize(q + boilTan * 0.007), t);
  I = I * sp.x;
  // Facular plage around spot groups.
  I = I + 0.45 * sp.z * (0.4 + 0.6 * plage);

  // Eddington-like limb darkening, plus the limb looking into cooler layers.
  // I(mu) = 1 - u(1 - mu), plus a small cubic term for the last few % of
  // the radius (where real profiles fall faster than linear).
  let om = 1.0 - mu;
  let limb = 1.0 - LIMB_U * om - 0.25 * om * om * om;
  let T = 5800.0 * (0.55 + 0.45 * pow(mu, 0.6)) + sp.y + 450.0 * fac + 350.0 * sp.z;
  var col = tint(T) * I * limb;

  // Local brightening at the eruption site (smooth, bounded).
  let fd = normalize(rotY(params.flashDir.xyz, params.spin));
  let ang = acos(clamp(dot(n, fd), -1.0, 1.0));
  col = col * (1.0 + params.flash * 1.6 * smoothstep(0.30, 0.0, ang));
  return col * params.radiance;
}

// Electron density (Baumbach, normalised) modulated by streamers that only
// depend on direction, so they read as radial rays.
fn coronaDensity(p: vec3f, r: f32, t: f32) -> f32 {
  let d = rotY(p / r, -params.spin * 0.5);
  let base = 0.036 * pow(r, -1.5) + 1.55 * pow(r, -6.0) + 2.99 * pow(r, -16.0);
  // Helmet streamers concentrated toward the equator, plumes near the poles.
  let s1 = fbm3(d * 2.6 + vec3f(0.0, 0.0, t * 0.01), 3);
  let s2 = perlin3d(d * 11.0 + vec3f(t * 0.02, 0.0, 0.0));
  let eq = exp(-pow(d.y / 0.45, 2.0));
  let streamer = pow(clamp(0.55 + 0.9 * s1, 0.0, 1.0), 2.2) * (0.5 + 1.1 * eq) + 0.25 * max(s2, 0.0) * (1.0 - eq);
  // Streamers taper with height (narrow cusps).
  let taper = mix(1.0, streamer * 1.6, smoothstep(1.0, 1.6, r));
  return base * (0.45 + 0.9 * streamer) * taper;
}

fn corona(ro: vec3f, rd: vec3f, tEnd: f32, jitter: f32, t: f32) -> vec3f {
  let RMAX = 6.0;
  let b = dot(ro, rd);
  let c = dot(ro, ro) - RMAX * RMAX;
  let disc = b * b - c;
  if (disc <= 0.0) {
    return vec3f(0.0);
  }
  let t0 = max(-b - sqrt(disc), 0.0);
  let t1 = min(-b + sqrt(disc), tEnd);
  if (t1 <= t0) {
    return vec3f(0.0);
  }
  // Closest approach: sample densely around it (where the integrand peaks).
  let tc = clamp(-b, t0, t1);
  let STEPS = max(i32(params.quality.x), 1);
  var acc = 0.0;
  for (var i = 0; i < STEPS; i = i + 1) {
    // Map u in (-1,1) with a cubic so samples cluster near tc.
    let u = (f32(i) + jitter) / f32(STEPS) * 2.0 - 1.0;
    let w = u * u * u;
    let tt = select(tc + (t1 - tc) * w, tc + (tc - t0) * w, w < 0.0);
    let dw = 3.0 * u * u * select(t1 - tc, tc - t0, w < 0.0) * (2.0 / f32(STEPS)) + 1e-4;
    let p = ro + rd * tt;
    let r = max(length(p), 1.0);
    acc = acc + coronaDensity(p, r, t) * dw;
  }
  // K-corona is Thomson-scattered photospheric light: pearly, slightly warm.
  return mix(tint(5600.0), vec3f(1.0, 0.9, 0.8), 0.3) * acc * 0.55;
}

fn chromosphere(rho: f32, a: f32, t: f32) -> vec3f {
  let h = rho - 1.0;
  if (h < 0.0 || h > 0.05) {
    return vec3f(0.0);
  }
  // Spicules: fine radial jets (high angular frequency, low radial frequency).
  let s = perlin3d(vec3f(cos(a) * 190.0, sin(a) * 190.0, h * 22.0 - t * 0.25));
  let s2 = perlin3d(vec3f(cos(a) * 70.0, sin(a) * 70.0, h * 9.0 + t * 0.1));
  let height = 0.006 + 0.010 * clamp(0.5 + 1.6 * s2, 0.0, 1.0);
  let jets = clamp(0.35 + 1.8 * s, 0.0, 1.0);
  let prof = exp(-h / 0.0025) + jets * (1.0 - smoothstep(0.0, height, h));
  return tint(3600.0) * prof * 0.5 * params.radiance;
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let ndc = vec2f((uv.x * 2.0 - 1.0 - params.lens.x) * params.aspect, (1.0 - uv.y * 2.0) - params.lens.y);
  let rd = normalize(params.camFwd.xyz + (params.camRight.xyz * ndc.x + params.camUp.xyz * ndc.y) * params.tanHalf);
  let ro = params.camPos.xyz;
  let b = dot(ro, rd);
  let c = dot(ro, ro) - 1.0;
  let disc = b * b - c;
  let t = params.time;
  let rho = sqrt(max(dot(ro, ro) - b * b, 0.0));
  // Angular footprint of one pixel (uniform control flow).
  let pixAng = abs(dpdy(uv.y)) * 2.0 * params.tanHalf;
  // Signed distance to the photosphere limb in pixels: d(rho)/d(angle) =
  // sqrt(dist^2 - rho^2) for a sphere centred at the origin.
  let dist = length(ro);
  let limbGrad = max(pixAng * sqrt(max(dist * dist - rho * rho, 1e-4)), 1e-6);
  let px = limbGrad;
  let jitter = hash1(dot(frag.xy, vec2f(0.1031, 0.11369)));
  let a = atan2(rd.y, rd.x);

  // Background: stars + corona + chromosphere, used outside and as the AA edge.
  var tEnd = 1e9;
  if (disc > 0.0) {
    tEnd = -b - sqrt(disc);
  }
  let layer = params.layer > 0.5;
  var outside = vec3f(0.0);
  if (rho > 0.985) {
    let co = corona(ro, rd, tEnd, jitter, t);
    let chrom = chromosphere(rho, a, t);
    if (!layer) {
      outside = galaxySky(rd, t, pixAng, 1.0) + co * params.radiance * 0.4 + chrom * 1.6;
    } else {
      // Map tile: the corona fades out well before the tile border so the layer
      // reads as a soft halo around the disc, not a glowing rectangle.
      let fw = clamp(params.layer - 1.0, 0.0, 1.0);
      let glowFade = mix(1.0 - smoothstep(1.18, 2.45, rho), 1.0, fw);
      outside = (co * params.radiance * 0.4 + chrom * 1.6) * glowFade * mix(0.5, 1.0, fw);
    }
  }

  let cov = clamp((1.0 - rho) / px + 0.5, 0.0, 1.0); // 1 px analytic coverage
  var col = outside;
  if (cov > 0.0 && disc > 0.0) {
    let th = -b - sqrt(max(disc, 0.0));
    let p = ro + rd * th;
    let n = normalize(p);
    let mu = clamp(dot(n, -rd), 0.0, 1.0);
    col = mix(outside, photosphere(n, mu, t), cov);
  }

  // Heat-haze mask: wide annulus hugging the limb, reaching over the
  // prominences and inner corona, faint over the disc edge.
  let h = max(rho - 1.0, 0.0);
  let hazeOut = exp(-h * 1.30) * (1.0 - smoothstep(1.9, 2.9, h));
  let hazeDisc = 0.58 + 0.42 * smoothstep(0.40, 1.0, rho);
  let haze = select(hazeDisc, hazeOut, rho >= 1.0);
  if (layer) {
    // lens.z: outer radius of the tile's radial fade; 0 = none (the tile covers the viewport).
    var fade = 1.0;
    if (params.lens.z > 0.0) {
      let d = length(ndc);
      fade = 1.0 - smoothstep(0.72 * params.lens.z, params.lens.z, d);
    }
    // lens.w: near-camera opacity of the map tile (0 = unset, fully opaque).
    fade = fade * select(1.0, params.lens.w, params.lens.w > 0.0);
    return vec4f(col * fade, cov * fade);
  }
  return vec4f(col, haze);
}
