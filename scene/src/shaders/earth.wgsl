// Tierra: Earth lit by the Sun from the side.
// - Surface: NASA Blue Marble albedo (sRGB texture, night lights in alpha),
//   ocean mask -> GGX sun glint with Fresnel.
// - Light reaching every point is attenuated through the atmosphere, so the
//   terminator is soft and reddened physically (not a smoothstep).
// - Clouds: tierra_clouds.jpg on a shell above the ground (own intersection ->
//   parallax), advected in-shader (exact zonal drift + curl turbulence)
//   and casting shadows offset along the sun direction.
// - Aura: faint glow outside the limb (its alpha is a legacy mask, ignored downstream).
// - Limb refraction: the sky behind the limb (stars, Sun) is sampled along a ray bent
//   toward the planet per pixel, with tangential scintillation (common.wgsl).
// - Atmosphere: single scattering Rayleigh + Mie, raymarched in a shell
//   (view x light steps from params.quality; 16 x 6 at the default tier). Blue limb, orange band at the terminator.
// - Night side: city lights (~2700 K sodium) dimmed by clouds.

import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { hash1 } from "@vgpu/wgsl-std/hash";
import { galaxySky, blackbodyWB, fbm3, limbRefract, sunDisc } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  tanHalf: f32,
  sunE: f32,
  spin: f32,
  cloudDrift: f32,
  cityGain: f32,
  starGain: f32,
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  sunDir: vec4f,
  north: vec4f,
  prime: vec4f,
  quality: vec4f, // x = atmosphere view steps, y = sun steps per view step, z = limb refraction strength (cfg.hazeStrength)
  lens: vec4f, // xy = principal-point offset (NDC), full viewport covered
  layer: f32, // 1 = system-map layer tile (transparent over black, premultiplied output)
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var day: texture_2d<f32>;
@group(0) @binding(2) var ocean: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var clouds: texture_2d<f32>;
@group(0) @binding(5) var skyTex: texture_2d<f32>;
@group(0) @binding(6) var skySamp: sampler;

const PI: f32 = 3.14159265;
const R_TOP: f32 = 1.05;
const H_R: f32 = 0.0055;
const H_M: f32 = 0.0012;
const BETA_R: vec3f = vec3f(8.5, 19.8, 48.3);
const BETA_M: f32 = 21.0;
const MIE_G: f32 = 0.78;
const CLOUD_H: f32 = 0.008;
// Limb refraction of the background: 1.1 deg at the surface (doubled seen from
// orbit), scale height = H_R. See limbRefract in common.wgsl.
const REFR_K: f32 = 0.0192;
// Cloud flow: zonal wind scale (uv.x / s), curl amplitude (rad).
const CLOUD_WIND: f32 = 0.0010; // exact accumulated zonal drift: offset = wind(lat) * CLOUD_WIND * t
const CLOUD_TURB: f32 = 0.010;
const CLOUD_LO: f32 = 0.05;  // thin cloud stays translucent ...
const CLOUD_HI: f32 = 1.25;  // ... thick cloud bright but never clipped
const CLOUD_OPACITY: f32 = 0.82;
// Aura outside the limb: tint, scale height (sphere radii), intensity (x sunE),
// haze mask on the annulus and on the disc limb.
const AURA_COL: vec3f = vec3f(0.30, 0.55, 1.0);
const AURA_H: f32 = 0.022;
const AURA_I: f32 = 0.10;
const AURA_G: f32 = 0.70;
const AURA_MASK: f32 = 0.55;
const AURA_LIMB_MASK: f32 = 0.18;

fn raySphere(ro: vec3f, rd: vec3f, r: f32) -> vec2f {
  let b = dot(ro, rd);
  let c = dot(ro, ro) - r * r;
  let d = b * b - c;
  if (d < 0.0) {
    return vec2f(1e9, -1e9);
  }
  let s = sqrt(d);
  return vec2f(-b - s, -b + s);
}

// Optical depth (Rayleigh, Mie) from p toward the sun. Returns a huge value
// when the planet blocks the sun (night side / shadowed air).
fn sunDepth(p: vec3f, L: vec3f) -> vec2f {
  let ex = raySphere(p, L, R_TOP);
  let len = max(ex.y, 0.0);
  let STEPS = max(i32(params.quality.y), 1);
  let dt = len / f32(STEPS);
  var od = vec2f(0.0);
  for (var i = 0; i < STEPS; i = i + 1) {
    let q = p + L * ((f32(i) + 0.5) * dt);
    let h = length(q) - 1.0;
    if (h < 0.0) {
      return vec2f(1e4);
    }
    od = od + vec2f(exp(-h / H_R), exp(-h / H_M)) * dt;
  }
  return od;
}

fn trans(od: vec2f) -> vec3f {
  return exp(-(BETA_R * od.x + vec3f(BETA_M * 1.1 * od.y)));
}

struct Atmo {
  inscatter: vec3f,
  transmit: vec3f,
}

fn atmosphere(ro: vec3f, rd: vec3f, tA: f32, tB: f32, L: vec3f, jitter: f32) -> Atmo {
  var res: Atmo;
  res.inscatter = vec3f(0.0);
  res.transmit = vec3f(1.0);
  if (tB <= tA) {
    return res;
  }
  let STEPS = max(i32(params.quality.x), 1);
  let dt = (tB - tA) / f32(STEPS);
  let mu = dot(rd, L);
  let phaseR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let g2 = MIE_G * MIE_G;
  let phaseM = 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + mu * mu)) /
    ((2.0 + g2) * pow(1.0 + g2 - 2.0 * MIE_G * mu, 1.5));
  var odView = vec2f(0.0);
  var sumR = vec3f(0.0);
  var sumM = vec3f(0.0);
  for (var i = 0; i < STEPS; i = i + 1) {
    let p = ro + rd * (tA + (f32(i) + jitter) * dt);
    let h = max(length(p) - 1.0, 0.0);
    let dR = exp(-h / H_R) * dt;
    let dM = exp(-h / H_M) * dt;
    odView = odView + vec2f(dR, dM);
    let odSun = sunDepth(p, L);
    let T = trans(odView + odSun);
    sumR = sumR + T * dR;
    sumM = sumM + T * dM;
  }
  res.inscatter = (sumR * BETA_R * phaseR + sumM * BETA_M * phaseM) * params.sunE;
  res.transmit = trans(odView);
  return res;
}

// Earth-fixed frame: x = prime meridian, y = 90E, z = north. Rotates with spin.
fn toEarth(d: vec3f, spin: f32) -> vec3f {
  let N = params.north.xyz;
  let P = params.prime.xyz;
  let E = cross(N, P);
  let x = dot(d, P);
  let y = dot(d, E);
  let c = cos(spin);
  let s = sin(spin);
  return vec3f(c * x + s * y, -s * x + c * y, dot(d, N));
}

fn equirect(e: vec3f) -> vec2f {
  let lon = atan2(e.y, e.x);
  let lat = asin(clamp(e.z, -1.0, 1.0));
  return vec2f(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
}

// Zonal wind profile of the cloud deck (trades easterly, mid-latitude westerlies).
fn cloudWind(lat: f32) -> f32 {
  let a = abs(lat);
  return -0.7 * exp(-pow((a - 0.30) / 0.22, 2.0)) + 1.0 * exp(-pow((a - 0.85) / 0.25, 2.0));
}

// Cloud cover at direction d. Exact accumulated zonal drift per latitude, plus divergence-free curl turbulence
// that grows with the latitude gradient of the cover (fronts curl first).
fn cloudDensity(d: vec3f, dx: vec2f, dy: vec2f) -> f32 {
  let e = toEarth(d, params.spin + params.cloudDrift);
  let uv = equirect(e);
  let lat = (0.5 - uv.y) * PI;
  let lon = (uv.x - 0.5) * 2.0 * PI;
  let t = params.time;
  let l1 = textureSampleLevel(clouds, samp, uv + vec2f(0.0, 0.006), 4.0).r;
  let l0 = textureSampleLevel(clouds, samp, uv - vec2f(0.0, 0.006), 4.0).r;
  let edge = clamp(abs(l1 - l0) * 5.0, 0.0, 1.0);
  let kx = 3.0;
  let ky = 11.0;
  let en = 0.35;
  let c0 = vec3f(cos(lon) * kx, sin(lon) * kx, lat * ky + t * 0.02);
  let psi0 = perlin3d(c0);
  let psiLat = perlin3d(vec3f(c0.xy, c0.z + en));
  let lonE = lon + en / kx;
  let psiLon = perlin3d(vec3f(cos(lonE) * kx, sin(lonE) * kx, c0.z));
  let amp = CLOUD_TURB * (0.4 + 2.0 * edge);
  let cl = max(cos(lat), 0.2);
  let disp = vec2f(amp * (psiLat - psi0) / en / (2.0 * PI * cl), amp * (psiLon - psi0) / en / PI);
  let uvT = uv + disp;
  let wnd = cloudWind(lat) * CLOUD_WIND * sin(0.017453293 * t) / 0.017453293; // bounded drift (period 360 s)
  let c = textureSampleGrad(clouds, samp, uvT - vec2f(wnd, 0.0), dx, dy).r;
  return CLOUD_OPACITY * smoothstep(CLOUD_LO, CLOUD_HI, c);
}

fn ggx(nh: f32, a: f32) -> f32 {
  let a2 = a * a;
  let d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}

// Analytic 1 px coverage of the unit sphere limb from the pixel footprint:
// returns (coverage, tangent distance) for a ray and a sphere at the origin.
fn sphereCover(ro: vec3f, rd: vec3f, rad: f32, pixAng: f32) -> vec2f {
  let tca = -dot(ro, rd);
  let r2 = dot(ro, ro);
  let h = sqrt(max(r2 - tca * tca, 0.0));
  // d(distance to axis)/d(pixel angle) = |tca| at the closest-approach point.
  let grad = max(pixAng * abs(tca), 1e-6);
  let cov = select(0.0, clamp((rad - h) / grad + 0.5, 0.0, 1.0), tca > 0.0);
  return vec2f(cov, tca);
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let ndc = vec2f(uv.x * 2.0 - 1.0 - params.lens.x, 1.0 - uv.y * 2.0 - params.lens.y);
  let ro = params.camPos.xyz;
  let rd = normalize(params.camFwd.xyz + params.camRight.xyz * ndc.x * params.aspect * params.tanHalf +
    params.camUp.xyz * ndc.y * params.tanHalf);
  let L = normalize(params.sunDir.xyz);
  let jitter = hash1(dot(frag.xy, vec2f(0.1031, 0.11369)));
  // Angular footprint of one pixel (uniform control flow).
  let pixAng = abs(dpdy(uv.y)) * 2.0 * params.tanHalf;

  let hitG = raySphere(ro, rd, 1.0);
  let hitA = raySphere(ro, rd, R_TOP);
  let hitC = raySphere(ro, rd, 1.0 + CLOUD_H);
  let covHit = sphereCover(ro, rd, 1.0, pixAng);
  let cov = covHit.x;
  let groundHit = hitG.x > 0.0 && hitG.x < 1e8;
  let tSurf = select(covHit.y, hitG.x, groundHit);

  // Texture coordinates (computed in uniform control flow for derivatives).
  let pG = ro + rd * tSurf;
  let nGe = normalize(pG);
  let eG = toEarth(nGe, params.spin);
  let tuv = equirect(eG);
  // Seam-safe gradients: take the smaller of u and wrapped u derivatives.
  let u2 = fract(tuv.x + 0.5);
  var dx = vec2f(dpdx(tuv.x), dpdx(tuv.y));
  var dy = vec2f(dpdy(tuv.x), dpdy(tuv.y));
  let dx2 = dpdx(u2);
  let dy2 = dpdy(u2);
  if (abs(dx2) < abs(dx.x)) { dx.x = dx2; }
  if (abs(dy2) < abs(dy.x)) { dy.x = dy2; }
  let dtex = textureSampleGrad(day, samp, tuv, dx, dy);
  let ocn = textureSampleGrad(ocean, samp, tuv, dx, dy).r;

  var fgCol = vec3f(0.0);
  var fgHaze = 0.0;
  if (cov > 0.0) {
    let n = nGe;
    let V = -rd;
    let NdotL = dot(n, L);
    let sunT = trans(sunDepth(pG + n * 0.0004, L));
    let E = params.sunE * sunT;

    // Clouds seen along the view ray (parallax: separate intersection).
    let cT = select(tSurf, hitC.x, hitC.x > 0.0 && hitC.x < 1e8);
    let pC = ro + rd * cT;
    let nC = normalize(pC);
    let cView = cloudDensity(nC, dx, dy);
    // Cloud shadow: walk from the ground to the cloud shell toward the sun.
    let pS = normalize(pG + L * (CLOUD_H / max(NdotL, 0.08)));
    let shadow = 1.0 - 0.75 * cloudDensity(pS, dx, dy) * smoothstep(-0.02, 0.05, NdotL);

    let albedo = dtex.rgb;
    let diff = albedo * max(NdotL, 0.0) * shadow;
    // Ocean glint: GGX, roughness from wind-blown waves.
    let H = normalize(L + V);
    let nh = max(dot(n, H), 0.0);
    let vh = max(dot(V, H), 0.0);
    let NdotV = max(dot(n, V), 0.02);
    let F = 0.02 + 0.98 * pow(1.0 - vh, 5.0);
    let spec = ggx(nh, 0.16) * F / (4.0 * NdotV) * step(0.0, NdotL) * ocn * shadow;
    var surf = (diff + vec3f(spec)) * E;

    // Clouds: bright, lit through the same reddened sunlight, soft terminator.
    let cNL = dot(nC, L);
    let cSunT = trans(sunDepth(pC, L));
    let cloudLit = 0.92 * params.sunE * cSunT * max(cNL * 0.85 + 0.15, 0.0) * smoothstep(-0.12, 0.06, cNL);

    // City lights on the night side (fade across the twilight zone).
    let night = 1.0 - smoothstep(-0.08, 0.06, NdotL);
    // Black Marble also carries moonlit land/ice: keep only the lights.
    let lights = max(dtex.a - 0.22, 0.0) / 0.78;
    let cities = pow(lights, 2.2) * night * params.cityGain;
    let city = blackbodyWB(2700.0, 5800.0) * cities;
    surf = surf + city * (1.0 - 0.85 * cView);
    // City light scattered inside the clouds above them.
    let cloudCol = vec3f(cloudLit) + city * 0.35;
    var colG = mix(surf, cloudCol, cView * 0.9);
    // Disc-limb shimmer.
    fgHaze = AURA_LIMB_MASK * pow(1.0 - max(dot(n, V), 0.0), 3.0);
    // Atmosphere between the camera and the ground (tangent point for the
    // partial-coverage pixels just outside/inside the limb).
    if (hitA.x < 1e8) {
      let tA = max(hitA.x, 0.0);
      let at = atmosphere(ro, rd, tA, tSurf, L, jitter);
      colG = colG * at.transmit + at.inscatter;
    }
    fgCol = colG;
  }

  let layer = params.layer > 0.5;
  var bgCol = vec3f(0.0);
  var bgHaze = 0.0;
  if (cov < 0.999) {
    // Space behind the atmosphere: stars and (if in view) the sun disc.
    // Per-ray: the sky behind the limb is sampled along the refracted direction,
    // so the setting Sun is flattened (bottom lifted more than top) and stars
    // near the limb are displaced; scintillation is tangential to the limb.
    var colS = vec3f(0.0);
    if (!layer) {
      let rdS = limbRefract(ro, rd, REFR_K, H_R, params.quality.z, params.time);
      colS = galaxySky(rdS, params.time, pixAng, 1.0) * max(params.starGain, 0.05) * 1.6;
      colS = colS + sunDisc(rdS, L, 0.012, pixAng, 1.0) * 0.5;
    }
    // Atmosphere through the limb air (full shell chord for the miss path).
    if (hitA.x < 1e8) {
      let tA = max(hitA.x, 0.0);
      let atmo = atmosphere(ro, rd, tA, hitA.y, L, jitter);
      colS = colS * atmo.transmit + atmo.inscatter;
    }
    // Aura outside the limb: exp(-h/H) glow with a Rayleigh lobe on the lit side
    // and a Henyey-Greenstein forward crescent when the Sun is behind the planet.
    let tca = -dot(ro, rd);
    if (tca > 0.0) {
      let pc = ro + rd * tca;
      let dmin = length(pc);
      let h = max(dmin - 1.0, 0.0);
      if (h < 9.0 * AURA_H) {
        let dens = exp(-h / AURA_H);
        let cosT = dot(pc / max(dmin, 1e-4), L);
        let lit = smoothstep(-0.30, 0.45, cosT);
        let mu = dot(rd, L);
        let g2 = AURA_G * AURA_G;
        let hg = (1.0 - g2) / pow(1.0 + g2 - 2.0 * AURA_G * mu, 1.5);
        let fwdLit = 0.18 + 0.82 * smoothstep(-0.25, 0.05, cosT); // faint full ring even deep in the shadow cone
        colS = colS + AURA_COL * AURA_I * params.sunE * dens * (0.75 * (1.0 + mu * mu) * lit + 0.12 * hg * fwdLit);
        let fade = 1.0 - smoothstep(5.0 * AURA_H, 9.0 * AURA_H, h);
        bgHaze = AURA_MASK * exp(-h / (1.4 * AURA_H)) * (0.45 + 0.55 * max(lit, fwdLit * clamp(hg * 0.2, 0.0, 1.0))) * fade;
      }
    }
    bgCol = colS;
  }

  var col = bgCol;
  var haze = bgHaze;
  if (cov >= 0.999) {
    col = fgCol;
    haze = fgHaze;
  } else if (cov > 0.0) {
    col = mix(bgCol, fgCol, cov);
    haze = mix(bgHaze, fgHaze, cov);
  }
  if (layer) {
    var fade = 1.0;
    if (params.lens.z > 0.0) {
      let ndcIso = vec2f(ndc.x * params.aspect, ndc.y);
      let d = length(ndcIso);
      fade = 1.0 - smoothstep(0.72 * params.lens.z, params.lens.z, d);
    } else {
      fade = smoothstep(0.0, 0.06, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    }
    // lens.w: near-camera opacity of the map tile (0 = unset, fully opaque).
    fade = fade * select(1.0, params.lens.w, params.lens.w > 0.0);
    return vec4f(col * fade, cov * fade);
  }
  return vec4f(col, haze);
}
