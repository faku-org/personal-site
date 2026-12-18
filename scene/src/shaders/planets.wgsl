// Planets: analytic sun-lit spheres (Luna, Marte, Júpiter, Saturno, Neptuno)
// with the same HDR/bloom pipeline. The camera orbits slowly, so the phase
// cycles and the Sun disc/glare swings into frame when looking sunward.
//
// Surfaces come from equirectangular maps (assets/planets/, lon 0 at centre):
//  - Airless bodies (Luna, Galilean moons): Lommel-Seeliger/Lambert blend, so
//    the full phase is flat like the real Moon and the terminator is crisp.
//    Luna also gets height-map normals (finite differences in a tangent frame).
//  - Marte: height-map normals + Lambert with a thin dusty atmosphere.
//  - Gas giants: Lambert + Minnaert limb darkening, no normal map. The bands
//    are advected IN the shader: exact accumulated zonal drift per latitude, a swirl
//    around Jupiter's Great Red Spot and curl-noise turbulence stronger on
//    band edges.
//  - Saturno: ring opacity/colour from saturno_rings.png (radial lookup),
//    lit/unlit faces, planet shadow on the rings and ring shadow on the planet.
//  - Aura: atmosphere glow outside the limb (exp(-h/H), Rayleigh + strong
//    forward scattering crescent when the Sun is behind). Its alpha is the heat
//    haze mask, so the haze pass makes the aura itself shimmer.
//
// Texture footprints are analytic (pixel angle x distance), never dpdx of the
// atan2 longitude, so there is no seam line and no shimmer on the 4k maps.

import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { starfield, rotY, spaceColor } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  tanHalf: f32,
  body: f32, // 0 luna, 1 marte, 2 jupiter, 3 saturno, 4 neptuno
  radiance: f32,
  spin: f32,
  tilt: f32,
  pad: f32,
  sunDir: vec4f, // world direction TO the sun
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var lunaTex: texture_2d<f32>;
@group(0) @binding(3) var lunaHeight: texture_2d<f32>;
@group(0) @binding(4) var marsTex: texture_2d<f32>;
@group(0) @binding(5) var marsHeight: texture_2d<f32>;
@group(0) @binding(6) var jupiterTex: texture_2d<f32>;
@group(0) @binding(7) var saturnTex: texture_2d<f32>;
@group(0) @binding(8) var ringTex: texture_2d<f32>;
@group(0) @binding(9) var neptuneTex: texture_2d<f32>;
@group(0) @binding(10) var ioTex: texture_2d<f32>;
@group(0) @binding(11) var europaTex: texture_2d<f32>;
@group(0) @binding(12) var ganymedeTex: texture_2d<f32>;
@group(0) @binding(13) var callistoTex: texture_2d<f32>;

const PI: f32 = 3.14159265;

// --- Tunables ----------------------------------------------------------------
// Lit-surface scale (maps -> HDR), per body: albedo gain.
const GAIN_LUNA: f32 = 1.0;
const GAIN_MARS: f32 = 1.0;
const GAIN_JUPITER: f32 = 0.80;
const GAIN_SATURN: f32 = 0.70;
const GAIN_NEPTUNE: f32 = 1.0;
const GAIN_MOON: f32 = 1.0;
const SUN_LIT: f32 = 1.9; // base irradiance on the surface before radiance
const NIGHT_AMBIENT: f32 = 0.0;   // night side is black: only the aura rim glows
const EARTHSHINE: f32 = 0.013;    // Luna night side (blue-ish)

// Height-map relief: slope = RELIEF * dh/du / (2 pi cos(lat)); higher = deeper.
const RELIEF_LUNA: f32 = 0.060;
const RELIEF_MARS: f32 = 0.030;
const LS_BLEND: f32 = 0.78; // 0 = pure Lambert, 1 = pure Lommel-Seeliger

// Gas giants: Minnaert exponent (limb darkening).
const MINNAERT_JUPITER: f32 = 0.85;
const MINNAERT_SATURN: f32 = 0.88;
const MINNAERT_NEPTUNE: f32 = 0.80;

// Flow: zonal drift is exact and accumulated (per-latitude longitude offset = u(lat) * WIND * t).
// Two-phase period (s) only for the GRS swirl; zonal wind scale (uv.x / s per unit profile),
// curl turbulence amplitude (rad) and its extra gain on band edges.
const FLOW_T: f32 = 20.0;
const WIND_JUPITER: f32 = 0.0018;
const WIND_SATURN: f32 = 0.0022;
const WIND_NEPTUNE: f32 = 0.0016;
const TURB_JUPITER: f32 = 0.0055;
const TURB_SATURN: f32 = 0.0035;
const TURB_NEPTUNE: f32 = 0.0045;
const TURB_EDGE_GAIN: f32 = 1.6;
// Great Red Spot in jupiter_albedo.jpg: centre (u, v), swirl radius (rad on
// the sphere), swirl rate (rad/s at the core).
const GRS_UV: vec2f = vec2f(0.3625, 0.6125);
const GRS_R: f32 = 0.30;
const GRS_LOCK_IN: f32 = 0.24;  // inside this radius (rad) the spot drifts as one rigid body
const GRS_LOCK_OUT: f32 = 0.44; // ... blending back to the local zonal drift by this radius
const GRS_SPIN: f32 = 0.030;

// Saturn rings (Saturn radii), must match saturno_rings.png (x = inner -> outer).
const RING_IN: f32 = 1.2362;
const RING_OUT: f32 = 2.3267;
const RING_GAIN: f32 = 2.4;
const RING_WARM: vec3f = vec3f(1.16, 0.98, 0.76); // Cassini true colour: beige / tan
const POLE_BLEND: f32 = 0.85; // how much of the cyan polar cap is replaced by the band colour

// Aura per body: colour, scale height H (sphere radii), limb intensity,
// forward-scatter gain, haze mask on the annulus, haze mask on the disc limb.
const AURA_MARS_COL: vec3f = vec3f(0.95, 0.52, 0.28);
const AURA_MARS: vec4f = vec4f(0.009, 0.40, 2.2, 0.70);   // H, I, fwd, maskAnnulus
const AURA_JUPITER_COL: vec3f = vec3f(0.95, 0.76, 0.52);
const AURA_JUPITER: vec4f = vec4f(0.011, 0.10, 1.0, 0.45);
const AURA_SATURN_COL: vec3f = vec3f(0.96, 0.82, 0.58);
const AURA_SATURN: vec4f = vec4f(0.011, 0.11, 1.0, 0.45);
const AURA_NEPTUNE_COL: vec3f = vec3f(0.22, 0.52, 1.0);
const AURA_NEPTUNE: vec4f = vec4f(0.016, 0.42, 1.6, 0.80);
const AURA_G: f32 = 0.70;       // Henyey-Greenstein forward lobe
const HAZE_LIMB: f32 = 0.18;    // mask on the disc limb (surface shimmer), x (1-mu)^3

fn rotX(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
}
// World -> planet-local (untilt, then unspin). Local frame spins with the body.
fn toLocal(p: vec3f) -> vec3f {
  return rotY(rotX(p, -params.tilt), -params.spin);
}
fn toWorldDir(v: vec3f) -> vec3f {
  return rotX(rotY(v, params.spin), params.tilt);
}

fn sphereHit(ro: vec3f, rd: vec3f, centre: vec3f, rad: f32) -> vec2f {
  let oc = ro - centre;
  let b = dot(oc, rd);
  let c = dot(oc, oc) - rad * rad;
  let d = b * b - c;
  if (d <= 0.0) {
    return vec2f(1e9, -1e9);
  }
  let s = sqrt(d);
  return vec2f(-b - s, -b + s);
}

fn uvOf(n: vec3f) -> vec2f {
  let lon = atan2(n.z, n.x);
  let lat = asin(clamp(n.y, -1.0, 1.0));
  return vec2f(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
}

// Texture footprint per pixel in uv units (du, dv). pixAng = radians / pixel.
fn footprint(nL: vec3f, dist: f32, mu: f32, rad: f32, pixAng: f32) -> vec2f {
  let s = pixAng * dist / max(mu, 0.3) / rad;
  let cl = max(sqrt(max(1.0 - nL.y * nL.y, 0.0)), 0.12);
  return vec2f(s / (2.0 * PI * cl), s / PI);
}

fn texG(tex: texture_2d<f32>, uv: vec2f, g: vec2f) -> vec4f {
  return textureSampleGrad(tex, samp, uv, vec2f(g.x, 0.0), vec2f(0.0, g.y));
}

// Normal from a height map: central differences in the east/north tangent frame.
fn heightNormal(tex: texture_2d<f32>, uv: vec2f, g: vec2f, n: vec3f, relief: f32) -> vec3f {
  let dim = vec2f(textureDimensions(tex));
  let e = max(g, 1.0 / dim);
  let east = normalize(vec3f(-n.z, 0.0, n.x) + vec3f(1e-5, 0.0, 0.0));
  let north = normalize(vec3f(0.0, 1.0, 0.0) - n * n.y + vec3f(0.0, 1e-5, 0.0));
  let hE = texG(tex, uv + vec2f(e.x, 0.0), g).r;
  let hW = texG(tex, uv - vec2f(e.x, 0.0), g).r;
  let hN = texG(tex, uv - vec2f(0.0, e.y), g).r;
  let hS = texG(tex, uv + vec2f(0.0, e.y), g).r;
  let cl = max(sqrt(max(1.0 - n.y * n.y, 0.0)), 0.15);
  let slopeE = relief * (hE - hW) / (2.0 * e.x) / (2.0 * PI * cl);
  let slopeN = relief * (hN - hS) / (2.0 * e.y) / PI;
  return normalize(n - slopeE * east - slopeN * north);
}

// Airless-body reflectance: Lommel-Seeliger/Lambert blend (flat at full phase),
// crisp geometric terminator, no wrap lighting.
fn airlessLight(nShade: vec3f, nGeo: vec3f, V: vec3f, L: vec3f) -> f32 {
  let m0 = max(dot(nShade, L), 0.0);
  let mv = max(dot(nShade, V), 0.05);
  let ls = 2.0 * m0 / (m0 + mv);
  let li = mix(m0, ls, LS_BLEND);
  return li * smoothstep(0.0, 0.03, dot(nGeo, L));
}

// --- Zonal flow (gas giants) -----------------------------------------------------

// Signed zonal wind profile u(lat), roughly in [-1, 1.4]. lat in radians.
fn windU(body: i32, lat: f32) -> f32 {
  let a = abs(lat);
  if (body == 2) {
    // Jupiter: prograde equatorial jet, alternating prograde/retrograde belts.
    return 0.75 * exp(-pow(lat / 0.14, 2.0)) + 0.55 * cos(lat * 13.0 + 0.4) * (1.0 - 0.5 * smoothstep(0.9, 1.4, a));
  } else if (body == 3) {
    // Saturn: broad, fast equatorial jet, weak alternating jets poleward.
    return 1.25 * exp(-pow(lat / 0.45, 2.0)) - 0.22 * cos(lat * 10.0) * smoothstep(0.25, 0.6, a);
  }
  // Neptune: retrograde equator, prograde mid-latitudes.
  return -0.95 * exp(-pow(lat / 0.50, 2.0)) + 0.55 * exp(-pow((a - 0.95) / 0.30, 2.0));
}
fn windScale(body: i32) -> f32 {
  if (body == 2) { return WIND_JUPITER; }
  if (body == 3) { return WIND_SATURN; }
  return WIND_NEPTUNE;
}
fn turbScale(body: i32) -> f32 {
  if (body == 2) { return TURB_JUPITER; }
  if (body == 3) { return TURB_SATURN; }
  return TURB_NEPTUNE;
}

// Drift clock: the integral of a sinusoidal speed, so the accumulated shear is bounded
// (peak displacement = WIND / DRIFT_W) and nothing streaks after minutes of runtime.
// Speed at t=0 is the full WIND; it eases to 0 at a quarter period and reverses.
const DRIFT_W: f32 = 0.017453293; // 2 pi / 360 s
fn driftT(t: f32) -> f32 {
  return sin(DRIFT_W * t) / DRIFT_W;
}

// Exact zonal drift: every latitude ring is a rigid rotation, offset = u(lat) * WIND * t.
// Nothing accumulates smear and nothing repeats. The Great Red Spot is carried by a soft
// mask that blends to one uniform drift (the spot's own latitude speed) so it stays intact.
fn zonalShift(uv: vec2f, t: f32, body: i32) -> vec2f {
  let lat = (0.5 - uv.y) * PI;
  var off = windU(body, lat) * windScale(body) * driftT(t);
  if (body == 2) {
    let latG = (0.5 - GRS_UV.y) * PI;
    let offG = windU(2, latG) * windScale(2) * driftT(t);
    let cg = cos(latG);
    var d = vec2f(uv.x - (GRS_UV.x + offG), uv.y - GRS_UV.y);
    d.x = d.x - round(d.x);
    let r = length(vec2f(d.x * 2.0 * PI * cg, d.y * PI));
    off = mix(offG, off, smoothstep(GRS_LOCK_IN, GRS_LOCK_OUT, r));
  }
  return vec2f(uv.x - off, uv.y);
}

// Swirl around the (drifting) GRS for `tau` seconds. Applied on the zonally shifted uv.
fn grsSwirl(q0: vec2f, tau: f32) -> vec2f {
  let latG = (0.5 - GRS_UV.y) * PI;
  let cg = cos(latG);
  let c = GRS_UV; // q is already a texture-space coordinate: the spot sits at GRS_UV there
  var d = q0 - c;
  d.x = d.x - round(d.x);
  var p = vec2f(d.x * 2.0 * PI * cg, d.y * PI);
  let f = 1.0 - smoothstep(0.0, GRS_R, length(p));
  let a = GRS_SPIN * tau * f * f;
  let cs = cos(a);
  let sn = sin(a);
  p = vec2f(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
  return c + vec2f(p.x / (2.0 * PI * cg), p.y / PI);
}

// Colour of a gas-giant map with the flow applied: exact zonal drift, plus a divergence-free
// curl-noise displacement that gets stronger where the latitude gradient of the map
// luminance is large (band edges shear and curl first). Jupiter adds the GRS swirl with a
// two-phase crossfade (small angle only).
fn flowSample(tex: texture_2d<f32>, uv: vec2f, g: vec2f, body: i32, t: f32) -> vec3f {
  let lat = (0.5 - uv.y) * PI;
  let lon = (uv.x - 0.5) * 2.0 * PI;
  let lw = vec3f(0.299, 0.587, 0.114);
  let l1 = dot(textureSampleLevel(tex, samp, uv + vec2f(0.0, 0.008), 4.0).rgb, lw);
  let l0 = dot(textureSampleLevel(tex, samp, uv - vec2f(0.0, 0.008), 4.0).rgb, lw);
  let edge = clamp(abs(l1 - l0) * 7.0, 0.0, 1.0);
  let kx = 3.5;
  let ky = 15.0;
  let e = 0.35;
  let z = t * 0.045;
  let c0 = vec3f(cos(lon) * kx, sin(lon) * kx, lat * ky + z);
  let psi0 = perlin3d(c0);
  let psiLat = perlin3d(vec3f(c0.xy, c0.z + e));
  let lonE = lon + e / kx;
  let psiLon = perlin3d(vec3f(cos(lonE) * kx, sin(lonE) * kx, c0.z));
  let amp = turbScale(body) * (0.35 + TURB_EDGE_GAIN * edge);
  let dLon = amp * (psiLat - psi0) / e;
  let dLat = -amp * (psiLon - psi0) / e;
  let cl = max(cos(lat), 0.2);
  let uvT = uv + vec2f(dLon / (2.0 * PI * cl), -dLat / PI);
  let q = zonalShift(uvT, t, body);
  if (body != 2) {
    return texG(tex, q, g).rgb;
  }
  let ph0 = fract(t / FLOW_T);
  let ph1 = fract(t / FLOW_T + 0.5);
  let w0 = 1.0 - abs(2.0 * ph0 - 1.0);
  let s0 = texG(tex, grsSwirl(q, (ph0 - 0.5) * FLOW_T), g).rgb;
  let s1 = texG(tex, grsSwirl(q, (ph1 - 0.5) * FLOW_T), g).rgb;
  return mix(s1, s0, w0);
}

// --- Aura ------------------------------------------------------------------------

fn auraTint(body: i32) -> vec3f {
  if (body == 1) { return AURA_MARS_COL; }
  if (body == 2) { return AURA_JUPITER_COL; }
  if (body == 3) { return AURA_SATURN_COL; }
  return AURA_NEPTUNE_COL;
}
fn auraParams(body: i32) -> vec4f {
  if (body == 1) { return AURA_MARS; }
  if (body == 2) { return AURA_JUPITER; }
  if (body == 3) { return AURA_SATURN; }
  return AURA_NEPTUNE;
}

// Atmosphere glow for a ray whose closest approach to the centre is `pc`.
// h = |pc| - 1 > 0 outside the limb. rgb = glow (pre-radiance), a = haze mask.
fn auraOutside(body: i32, rd: vec3f, pc: vec3f, L: vec3f) -> vec4f {
  let ap = auraParams(body);
  let H = ap.x;
  let dmin = length(pc);
  let h = dmin - 1.0;
  if (h > 9.0 * H) {
    return vec4f(0.0);
  }
  let dens = exp(-h / H);
  let cosT = dot(pc / dmin, L);
  let lit = smoothstep(-0.30, 0.45, cosT);
  let mu = dot(rd, L);
  let rayl = 0.75 * (1.0 + mu * mu) * lit;
  // Forward scattering: crescent when the Sun is behind the planet.
  let g2 = AURA_G * AURA_G;
  let hg = (1.0 - g2) / pow(1.0 + g2 - 2.0 * AURA_G * mu, 1.5);
  let fwdLit = 0.18 + 0.82 * smoothstep(-0.25, 0.05, cosT); // faint full ring even deep in the shadow cone
  let glow = auraTint(body) * ap.y * dens * (rayl + ap.z * 0.12 * hg * fwdLit);
  let fade = 1.0 - smoothstep(5.0 * H, 9.0 * H, h);
  let mask = ap.w * exp(-h / (1.4 * H)) * (0.45 + 0.55 * max(lit, fwdLit * clamp(hg * 0.2, 0.0, 1.0))) * fade;
  return vec4f(glow, mask);
}
// Glow seen through the atmosphere above the disc, only in a thin rim at the limb
// (same lobes as the annulus so the edge is continuous). Night side stays black.
fn auraInside(body: i32, mu: f32, ndl: f32, rd: vec3f, L: vec3f) -> vec4f {
  let ap = auraParams(body);
  let s = pow(1.0 - clamp(mu, 0.0, 1.0), 6.0);
  let lit = smoothstep(-0.30, 0.45, ndl);
  let m = dot(rd, L);
  let g2 = AURA_G * AURA_G;
  let hg = (1.0 - g2) / pow(1.0 + g2 - 2.0 * AURA_G * m, 1.5);
  let fwdLit = 0.18 + 0.82 * smoothstep(-0.25, 0.05, ndl);
  let rayl = 0.75 * (1.0 + m * m) * lit;
  return vec4f(auraTint(body) * ap.y * s * (rayl + ap.z * 0.12 * hg * fwdLit), HAZE_LIMB * s);
}

// --- Moons -----------------------------------------------------------------------

fn moonAlbedo(idx: i32, uv: vec2f, g: vec2f) -> vec3f {
  if (idx == 0) { return texG(ioTex, uv, g).rgb; }
  if (idx == 1) {
    // Europa map is greyscale: pale ice, dark lineae tinted tan/reddish.
    let e = texG(europaTex, uv, g).r;
    return vec3f(e) * mix(vec3f(1.12, 0.80, 0.62), vec3f(0.97, 0.98, 1.0), smoothstep(0.30, 0.70, e));
  }
  if (idx == 2) { return texG(ganymedeTex, uv, g).rgb; }
  // Callisto map is greyscale: dark brownish grey.
  return vec3f(texG(callistoTex, uv, g).r) * vec3f(1.05, 0.92, 0.78);
}

// --- Saturn rings ----------------------------------------------------------------

fn ringU(r: f32) -> f32 {
  return (r - RING_IN) / (RING_OUT - RING_IN);
}
// Normal-incidence ring opacity at radius r (soft LOD, for shadows).
fn ringOpacity(r: f32) -> f32 {
  let u = ringU(r);
  if (u <= 0.0 || u >= 1.0) {
    return 0.0;
  }
  return textureSampleLevel(ringTex, samp, vec2f(u, 0.5), 1.5).a;
}

// Ring shadow on the planet: ray from the surface point toward the Sun crossing
// the ring plane inside the ring radii, using the same opacity lookup.
fn ringShadow(pLocal: vec3f, lLocal: vec3f) -> f32 {
  if (abs(lLocal.y) < 1e-3) {
    return 0.0;
  }
  let s = -pLocal.y / lLocal.y;
  if (s <= 0.0) {
    return 0.0;
  }
  let q = pLocal + lLocal * s;
  let tau = -log(max(1.0 - ringOpacity(length(q.xz)), 0.002));
  return 1.0 - exp(-tau / clamp(abs(lLocal.y), 0.2, 1.0));
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let t = params.time;
  let body = i32(params.body + 0.5);
  let ro = params.camPos.xyz;
  let fwd = normalize(params.camFwd.xyz);
  let right = normalize(params.camRight.xyz);
  let up = normalize(params.camUp.xyz);
  let ndc = vec2f((uv.x * 2.0 - 1.0) * params.aspect, (1.0 - uv.y * 2.0));
  let rd = normalize(fwd + (right * ndc.x + up * ndc.y) * params.tanHalf);
  let L = normalize(params.sunDir.xyz);
  let lLocal = normalize(toLocal(L));
  // Radians per pixel (uniform control flow).
  let pixAng = abs(dpdy(uv.y)) * 2.0 * params.tanHalf;

  var col = spaceColor + starfield(rd, 1.0) * 1.3;
  var haze = 0.0;

  // Sun disc + glare when looking sunward.
  let sunDot = dot(rd, L);
  if (sunDot > 0.90) {
    let ang = acos(clamp(sunDot, -1.0, 1.0));
    let disc = 1.0 - smoothstep(0.028, 0.036, ang);
    // Both terms are multiplied by a fade that reaches exactly 0 well inside the
    // 0.90 cutoff (ang = 0.451), so there is no visible dome edge.
    let fade = 1.0 - smoothstep(0.20, 0.44, ang);
    let glow = (10.0 * exp(-pow(ang / 0.035, 2.0)) + 0.5 * exp(-pow(ang / 0.22, 2.0))) * fade;
    col = col + vec3f(1.0, 0.93, 0.82) * (disc * 26.0 + glow) * 0.16 * params.radiance;
  }

  // --- Galilean moons (Jupiter) ---
  let mrad = array<f32, 4>(0.115, 0.10, 0.16, 0.155);
  let morb = array<f32, 4>(1.75, 2.05, 2.45, 2.85);
  let mspd = array<f32, 4>(0.055, 0.040, 0.027, 0.019);
  let mph = array<f32, 4>(0.7, 2.4, 4.1, 5.3);
  var bestT = 1e9;
  var moonHit = -1;
  if (body == 2) {
    for (var k = 0; k < 4; k = k + 1) {
      let a = mph[k] + t * mspd[k] * 6.2831;
      let lc = vec3f(cos(a) * morb[k], 0.012 * sin(a * 3.0 + f32(k)), sin(a) * morb[k]);
      let wc = toWorldDir(lc);
      let hh = sphereHit(ro, rd, wc, mrad[k]);
      if (hh.x > 0.0 && hh.x < bestT) {
        bestT = hh.x;
        moonHit = k;
      }
    }
  }

  // --- Planet sphere ---
  let ph = sphereHit(ro, rd, vec3f(0.0), 1.0);
  var planetT = 1e9;
  var pLocal = vec3f(0.0);
  if (ph.x > 0.0) {
    planetT = ph.x;
    pLocal = toLocal(normalize(ro + rd * ph.x));
  }

  // --- Saturn rings: plane intersection, radial lookup ---
  var ringEmit = vec3f(0.0);
  var ringAlpha = 0.0;
  var ringT = 1e9;
  if (body == 3) {
    let roL = toLocal(ro);
    let rdL = normalize(toLocal(rd));
    if (abs(rdL.y) > 1e-4) {
      let tt = -roL.y / rdL.y;
      if (tt > 0.0) {
        let q = roL + rdL * tt;
        let r = length(q.xz);
        let u = ringU(r);
        if (u > 0.0 && u < 1.0) {
          // Footprint along u from the pixel angle (texel LOD).
          let du = pixAng * tt / max(abs(rdL.y), 0.2) / (RING_OUT - RING_IN);
          let rs = textureSampleGrad(ringTex, samp, vec2f(u, 0.5), vec2f(du, 0.0), vec2f(0.0, 0.0));
          let a0 = clamp(rs.a, 0.0, 0.995);
          let tau0 = -log(1.0 - a0);
          let mv = abs(rdL.y);
          let ms = abs(lLocal.y);
          // Slant optical depth along the view ray.
          let aEff = 1.0 - exp(-tau0 / clamp(mv, 0.25, 1.0));
          // Planet shadow on the ring: sun ray vs the sphere.
          let bs = dot(q, lLocal);
          var shadow = 1.0;
          if (bs < 0.0) {
            let dm = length(q - lLocal * bs);
            shadow = smoothstep(0.985, 1.03, dm);
          }
          let sameSide = roL.y * lLocal.y > 0.0;
          let mu = dot(rd, L);
          // Forward scattering lobe (Sun ahead of the line of sight).
          let fwdSc = 0.60 + 1.6 * pow(max(mu, 0.0), 5.0);
          var light = vec3f(0.0);
          if (sameSide) {
            // Lit face: Lommel-Seeliger on the ring plane.
            light = rs.rgb * RING_WARM * (1.5 * ms / (ms + mv + 0.02)) * fwdSc;
          } else {
            // Unlit face: Sun light transmitted through the ring, warm and dim.
            let tauSun = tau0 / clamp(ms, 0.2, 1.0);
            light = rs.rgb * vec3f(1.0, 0.86, 0.66) * (0.035 + 0.55 * exp(-tauSun)) * fwdSc;
          }
          ringEmit = light * shadow * RING_GAIN;
          ringAlpha = aEff;
          ringT = tt;
        }
      }
    }
  }

  // Closest approach for the aura.
  let tca = -dot(ro, rd);
  let pc = ro + rd * max(tca, 0.0);
  let dmin = length(pc);

  let drawPlanet = planetT < 1e8;
  if (drawPlanet && planetT < bestT) {
    let nGeo = pLocal;
    let V = normalize(toLocal(ro) - pLocal);
    let mu = max(dot(nGeo, V), 0.0);
    let uvc = uvOf(nGeo);
    let g = footprint(nGeo, planetT, mu, 1.0, pixAng);
    let ndlGeo = dot(nGeo, lLocal);
    var surf = vec3f(0.0);
    if (body == 0) {
      let alb = texG(lunaTex, uvc, g).rgb * GAIN_LUNA;
      let nrm = heightNormal(lunaHeight, uvc, g, nGeo, RELIEF_LUNA);
      let li = airlessLight(nrm, nGeo, V, lLocal);
      surf = alb * (li * SUN_LIT + NIGHT_AMBIENT) + alb * vec3f(0.35, 0.45, 0.70) * EARTHSHINE; // earthshine
    } else if (body == 1) {
      let alb = texG(marsTex, uvc, g).rgb * GAIN_MARS;
      let nrm = heightNormal(marsHeight, uvc, g, nGeo, RELIEF_MARS);
      // Lambert, terminator softened slightly by the thin atmosphere.
      let li = max(dot(nrm, lLocal), 0.0) * smoothstep(-0.03, 0.10, ndlGeo);
      surf = alb * (li * SUN_LIT + NIGHT_AMBIENT);
      // Dust veil: slight butterscotch limb brightening on the lit side.
      let veil = pow(1.0 - mu, 4.0) * smoothstep(-0.05, 0.5, ndlGeo);
      surf = surf + AURA_MARS_COL * veil * 0.05;
    } else {
      var alb = vec3f(0.5);
      var k = MINNAERT_JUPITER;
      if (body == 2) {
        alb = flowSample(jupiterTex, uvc, g, 2, t) * GAIN_JUPITER;
        k = MINNAERT_JUPITER;
      } else if (body == 3) {
        alb = flowSample(saturnTex, uvc, g, 3, t);
        // Blend the cyan polar cap toward the surrounding band colour (keep a hint of the hexagon).
        let vRef = select(0.87, 0.13, uvc.y < 0.5);
        let bandRef = textureSampleLevel(saturnTex, samp, vec2f(uvc.x, vRef), 5.0).rgb;
        let wp = POLE_BLEND * (1.0 - smoothstep(0.045, 0.10, min(uvc.y, 1.0 - uvc.y)));
        alb = mix(alb, bandRef * (0.92 + 0.5 * (dot(alb, vec3f(0.333)) - dot(bandRef, vec3f(0.333)))), wp) * GAIN_SATURN;
        k = MINNAERT_SATURN;
      } else {
        alb = flowSample(neptuneTex, uvc, g, 4, t) * GAIN_NEPTUNE;
        k = MINNAERT_NEPTUNE;
      }
      // Lambert + Minnaert limb darkening: mu0^k * mu^(k-1).
      let m0 = max(ndlGeo, 0.0);
      var li = pow(m0, k) * pow(max(mu, 0.04), k - 1.0) * smoothstep(0.0, 0.05, ndlGeo + 0.02);
      if (body == 3) {
        li = li * (1.0 - 0.92 * ringShadow(pLocal, lLocal) * step(0.0, ndlGeo));
      }
      surf = alb * (li * SUN_LIT + NIGHT_AMBIENT);
    }
    // Atmosphere seen above the disc near the limb.
    if (body >= 1) {
      let ai = auraInside(body, mu, ndlGeo, rd, L);
      surf = surf + ai.rgb;
      haze = max(haze, ai.a);
    }
    col = surf * params.radiance * 0.35;
  } else if (body >= 1 && tca > 0.0 && dmin > 1.0) {
    // Aura around the limb (rays that miss the sphere).
    let ao = auraOutside(body, rd, pc, L);
    col = col + ao.rgb * params.radiance * 0.35;
    haze = max(haze, ao.a);
  }

  // Rings in front of whatever is behind them (planet, aura or sky).
  if (ringT < 1e8 && ringT < planetT) {
    col = mix(col, ringEmit * params.radiance * 0.9, clamp(ringAlpha, 0.0, 1.0));
    haze = haze * (1.0 - clamp(ringAlpha, 0.0, 1.0));
  }

  // Moons: opaque, in front of everything behind them.
  if (moonHit >= 0 && bestT < planetT) {
    let k = moonHit;
    let a = mph[k] + t * mspd[k] * 6.2831;
    let lc = vec3f(cos(a) * morb[k], 0.012 * sin(a * 3.0 + f32(k)), sin(a) * morb[k]);
    let wc = toWorldDir(lc);
    let pw = ro + rd * bestT;
    let nw = normalize(pw - wc);
    let nl = normalize(toLocal(nw));
    let Vm = normalize(toLocal(ro - pw));
    let mum = max(dot(nl, Vm), 0.0);
    let gm = footprint(nl, bestT, mum, mrad[k], pixAng);
    let alb = moonAlbedo(k, uvOf(nl), gm) * GAIN_MOON;
    let li = airlessLight(nl, nl, Vm, lLocal);
    col = (alb * (li * SUN_LIT + NIGHT_AMBIENT)) * params.radiance * 0.35;
    haze = 0.0;
  }

  return vec4f(col, haze);
}
