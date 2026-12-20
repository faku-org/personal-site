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
//  - Atmosphere (Marte, gas giants): physically based single scattering, the
//    same model as earth.wgsl but parameterised per body (shell top, Rayleigh
//    and Mie scale heights + spectral betas, Mie g, spectral absorption).
//    Direct sunlight on the surface is attenuated by the sun-path transmittance
//    (sunDepth), so terminators soften and redden from the optical depth, and
//    the raymarched inscatter is continuous across the limb: aerial perspective
//    over the disc, glow outside it, forward-scattering crescent sunward.
//    Airless bodies (Luna, Galilean moons) keep the hard terminator.
//
// Texture footprints are analytic (pixel angle x distance), never dpdx of the
// atan2 longitude, so there is no seam line and no shimmer on the 4k maps.

import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { hash1 } from "@vgpu/wgsl-std/hash";
import { galaxySky, rotY, limbRefract, sunDisc } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  tanHalf: f32,
  body: f32, // 0 luna, 1 marte, 2 jupiter, 3 saturno, 4 neptuno
  radiance: f32,
  spin: f32,
  tilt: f32,
  refr: f32, // cfg.hazeStrength: global multiplier of the per-ray limb refraction (0 = none)
  sunDir: vec4f, // world direction TO the sun
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  quality: vec4f, // x = atmosphere view steps, y = sun steps per view step
  lens: vec4f, // xy = principal-point offset (NDC), full viewport covered
  layer: f32, // 1 = system-map layer tile (transparent over black, premultiplied output)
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
@group(0) @binding(14) var skyTex: texture_2d<f32>;
@group(0) @binding(15) var skySamp: sampler;
// Earth in the lunar sky (only sampled for body 0).
@group(0) @binding(16) var dayTex: texture_2d<f32>;
@group(0) @binding(17) var oceanTex: texture_2d<f32>;
@group(0) @binding(18) var cloudsTex: texture_2d<f32>;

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
const NIGHT_AMBIENT: f32 = 0.0;   // night side is black: only the atmosphere rim glows
const JSHINE: f32 = 0.05;         // Jupiter-shine on the moons' side facing Jupiter
const MOON_AMBIENT: f32 = 0.14;   // Galilean moons' night side (sky and Jupiter light): textured, never a void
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

// Extended-sun angular radii (rad) and the Galilean moon orbital plane tilt.
// At 5.2 AU the Sun subtends ~0.05 deg; at 9.5 AU (Saturn) ~0.027 deg.
const SUN_ANG_JUPITER: f32 = 0.00087;
const SUN_ANG_SATURN: f32 = 0.00047;
// Art-directed penumbra softness (radians) added to the physical solar disc: the real
// penumbra is sub-pixel at these scales, so shadows read as hard cut-outs. A visible
// penumbra gives the same soft gradient the light has on the limb.
const SHADOW_SOFT_MOON: f32 = 0.0060;
const SHADOW_SOFT_RING: f32 = 0.0035;
const MOON_PLANE_TILT: f32 = 0.261799; // 15 deg toward the Sun (world orbit plane)
const MOON_PHASE0: f32 = 2.64; // phase offset (keeps the still-frame composition balanced)

// Atmosphere per body (radii normalised to planet radius = 1). Betas are given
// as zenith optical depths tau = beta * H in the comments at atmoParams().
// hazeMask = heat-haze mask gain on the annulus just outside the limb.
const HAZE_LIMB: f32 = 0.18;    // mask on the disc limb (surface shimmer), x (1-mu)^6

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

// --- Atmosphere: single scattering (same model as earth.wgsl) ------------------
// Shell top radius, Rayleigh/Mie/absorption scale heights, spectral betas
// (betaR/betaM = scattering coefficients, betaA = pure absorption), spectral
// Mie g per channel, inscatter gain, haze-mask gain on the outside annulus.
// Zenith optical depths (tau = beta * H):
//  - Marte (1): thin CO2, weak Rayleigh; dust dominates. Mie scattering is
//    butterscotch and a low dust layer absorbs blue > red, so the day limb
//    and terminator redden; spectral g tilts the forward lobe slightly blue.
//  - Júpiter (2): thick haze, strong Mie; UV-absorbing haze (betaA absorbs
//    blue >> green > red) makes the terminator soft and warm brown.
//  - Saturno (3): like Jupiter but paler, warmer cream, larger scale heights
//    (softer terminator), weaker blue absorption.
//  - Neptuno (4): strong Rayleigh (H2/He); methane absorbs red > green >> blue
//    (betaA), so limb and twilight band stay deep blue. Thin white Mie haze.
struct AtmoP {
  rTop: f32,
  hR: f32,
  hM: f32,
  hA: f32,
  betaR: vec3f,
  betaM: vec3f,
  betaA: vec3f,
  g: vec3f,
  gain: f32,
  hazeMask: f32,
}

fn atmoParams(body: i32) -> AtmoP {
  var ap: AtmoP;
  if (body == 1) {
    // Marte: real scale height ~11 km of 3390 (0.003): thin shell, crisp limb with a
    // thin whitish-blue haze line (MRO), almost no aerial perspective on the disc.
    // tauR (0.004,0.007,0.013), tauM scat (0.05,0.05,0.054), tauA (0.025,0.055,0.15)
    ap.rTop = 1.04; ap.hR = 0.0035; ap.hM = 0.0045; ap.hA = 0.0025;
    ap.betaR = vec3f(1.6, 3.3, 7.5);
    ap.betaM = vec3f(11.0, 11.0, 12.0);
    ap.betaA = vec3f(10.0, 22.0, 60.0);
    ap.g = vec3f(0.60, 0.66, 0.74); ap.gain = 10.0; ap.hazeMask = 0.70;
  } else if (body == 2) {
    // Júpiter: tauR (0.005,0.004,0.003), tauM scat (0.07,0.06,0.05), tauA (0.008,0.025,0.075)
    ap.rTop = 1.05; ap.hR = 0.008; ap.hM = 0.006; ap.hA = 0.005;
    ap.betaR = vec3f(0.67, 0.50, 0.33);
    ap.betaM = vec3f(12.0, 10.5, 8.4);
    ap.betaA = vec3f(1.5, 5.0, 15.0);
    ap.g = vec3f(0.86); ap.gain = 13.0; ap.hazeMask = 0.45;
  } else if (body == 3) {
    // Saturno: tauR (0.004,0.003,0.002), tauM scat (0.09,0.084,0.071), tauA (0.006,0.026,0.084)
    ap.rTop = 1.06; ap.hR = 0.010; ap.hM = 0.009; ap.hA = 0.009;
    ap.betaR = vec3f(0.38, 0.31, 0.22);
    ap.betaM = vec3f(10.0, 9.3, 7.9);
    ap.betaA = vec3f(0.7, 2.9, 9.3);
    ap.g = vec3f(0.86); ap.gain = 13.0; ap.hazeMask = 0.45;
  } else if (body == 4) {
    // Neptuno: tauR (0.014,0.036,0.086), tauM scat (0.013,0.013,0.013), tauA (0.072,0.027,0)
    ap.rTop = 1.05; ap.hR = 0.009; ap.hM = 0.005; ap.hA = 0.009;
    ap.betaR = vec3f(1.5, 4.0, 9.5);
    ap.betaM = vec3f(2.5, 2.5, 2.5);
    ap.betaA = vec3f(8.0, 3.0, 0.0);
    ap.g = vec3f(0.60); ap.gain = 5.5; ap.hazeMask = 0.80;
  } else {
    ap.rTop = 1.0; ap.hR = 0.01; ap.hM = 0.01; ap.hA = 0.01;
    ap.betaR = vec3f(0.0); ap.betaM = vec3f(0.0); ap.betaA = vec3f(0.0);
    ap.g = vec3f(0.5); ap.gain = 0.0; ap.hazeMask = 0.0;
  }
  return ap;
}

// Limb refraction angle at the surface (rad), per body: Earth's 1.1 deg scaled by
// the surface density relative to Earth (Marte 0.02, Jupiter 0.15, Saturn 0.18,
// Neptuno 0.40), times REFR_ART. Airless bodies: none.
const REFR_EARTH: f32 = 0.0192;
const REFR_ART: f32 = 5.0;
fn refrK(body: i32) -> f32 {
  var rel = 0.0;
  if (body == 1) { rel = 0.02; }
  else if (body == 2) { rel = 0.15; }
  else if (body == 3) { rel = 0.18; }
  else if (body == 4) { rel = 0.40; }
  return REFR_EARTH * rel * REFR_ART;
}

// Optical depths (Rayleigh, Mie, absorption) from p toward the sun, integrated
// through the shell. Huge when the planet blocks the sun; zero when the ray
// misses the shell entirely (early-out for ring points far from the limb).
fn sunDepth(p: vec3f, L: vec3f, ap: AtmoP) -> vec3f {
  let ex = sphereHit(p, L, vec3f(0.0), ap.rTop);
  if (ex.y <= 0.0) {
    return vec3f(0.0);
  }
  let STEPS = max(i32(params.quality.y), 1);
  let dt = ex.y / f32(STEPS);
  var od = vec3f(0.0);
  for (var i = 0; i < STEPS; i = i + 1) {
    let q = p + L * ((f32(i) + 0.5) * dt);
    let h = length(q) - 1.0;
    if (h < 0.0) {
      return vec3f(1e4);
    }
    od = od + vec3f(exp(-h / ap.hR), exp(-h / ap.hM), exp(-h / ap.hA)) * dt;
  }
  return od;
}

fn transmittance(od: vec3f, ap: AtmoP) -> vec3f {
  return exp(-(ap.betaR * od.x + ap.betaM * od.y + ap.betaA * od.z));
}

// Reference transmittance: two vertical columns of air (airmass 2, i.e. mu = 0.5).
// The albedo maps are defined as seen with the Sun and the camera on the lit disc
// at mid elevation, so the lit disc is normalised by this: brightness and
// saturation stay as drawn there, and only slant paths (twilight below
// mu ~ 0.5, the limb) pay the extra extinction.
fn zenithT(ap: AtmoP) -> vec3f {
  let z = transmittance(vec3f(ap.hR, ap.hM, ap.hA), ap);
  return z * z;
}

struct Atmo {
  inscatter: vec3f,
  transmit: vec3f,
}

// Single-scattering inscatter along the view ray segment [tA, tB] (inside the
// shell), with the sun path integrated per sample. One continuous model over
// the disc (tB = surface) and outside the limb (tB = shell exit): no seam.
fn atmosphere(ro: vec3f, rd: vec3f, tA: f32, tB: f32, L: vec3f, ap: AtmoP, jitter: f32) -> Atmo {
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
  let g = ap.g;
  let phaseM = (3.0 / (8.0 * PI)) * ((1.0 - g * g) * (1.0 + mu * mu)) /
    ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, vec3f(1.5)));
  var odView = vec3f(0.0);
  var sumR = vec3f(0.0);
  var sumM = vec3f(0.0);
  for (var i = 0; i < STEPS; i = i + 1) {
    let p = ro + rd * (tA + (f32(i) + jitter) * dt);
    let h = max(length(p) - 1.0, 0.0);
    let d = vec3f(exp(-h / ap.hR), exp(-h / ap.hM), exp(-h / ap.hA)) * dt;
    odView = odView + d;
    let T = transmittance(odView + sunDepth(p, L, ap), ap);
    sumR = sumR + T * d.x;
    sumM = sumM + T * d.y;
  }
  res.inscatter = (sumR * ap.betaR * phaseR + sumM * ap.betaM * phaseM) * (SUN_LIT * ap.gain);
  res.transmit = transmittance(odView, ap);
  return res;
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

// --- Analytic coverage / extended-sun disc overlap ---------------------------

// Signed pixel distance coverage of a sphere limb: 1 inside, 0 outside,
// linear over ~1 px using the per-pixel angular footprint pixAng.
// Returns (coverage, tangent distance along the ray).
fn sphereCover(ro: vec3f, rd: vec3f, centre: vec3f, rad: f32, pixAng: f32) -> vec2f {
  let oc = ro - centre;
  let tca = -dot(oc, rd);
  let r2 = dot(oc, oc);
  let h = sqrt(max(r2 - tca * tca, 0.0));
  // d(closest distance)/d(pixel angle) = |tca| at the closest-approach point.
  let grad = max(pixAng * abs(tca), 1e-6);
  let cov = select(0.0, clamp((rad - h) / grad + 0.5, 0.0, 1.0), tca > 0.0);
  return vec2f(cov, tca);
}

// Fraction (0..1) of a disc of radius R covered by a disc of radius r whose
// centre sits distance d away (circle-circle overlap area / pi R^2).
// Used for the Sun's disc occulted by a moon or a planet: the partial overlap
// gives the real penumbra and the full overlap the umbra.
fn discOverlap(R: f32, r: f32, d: f32) -> f32 {
  if (d >= R + r || R <= 1e-7) {
    return 0.0;
  }
  if (r >= d + R) {
    return 1.0;
  }
  if (R >= d + r) {
    return (r * r) / (R * R);
  }
  let d2 = d * d;
  let R2 = R * R;
  let r2 = r * r;
  let c1 = clamp((d2 + R2 - r2) / (2.0 * d * R), -1.0, 1.0);
  let c2 = clamp((d2 + r2 - R2) / (2.0 * d * r), -1.0, 1.0);
  let tri = max((-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R), 0.0);
  let area = r2 * acos(c2) + R2 * acos(c1) - 0.5 * sqrt(tri);
  return clamp(area / (PI * R2), 0.0, 1.0);
}

// Coverage of the Sun's disc (angular radius sunAng) by a sphere at `centre`,
// seen from surface point p. Only counts when the occluder is sunward of p.
fn sphereShadow(p: vec3f, centre: vec3f, rad: f32, L: vec3f, sunAng: f32) -> f32 {
  let to = centre - p;
  let dist = length(to);
  if (dist <= rad + 1e-4) {
    return 0.0;
  }
  let s = dot(to, L);
  if (s <= 0.0) {
    return 0.0;
  }
  let sep = acos(clamp(s / dist, -1.0, 1.0));
  let occ = asin(clamp(rad / dist, 0.0, 1.0));
  return discOverlap(sunAng, occ, sep);
}

// --- Galilean moons: world-frame orbital plane -------------------------------
// Radii in Jupiter radii: about 1.6x the real ratios (Io 0.026, Europa 0.022, Ganymede 0.038, Callisto
// 0.034), so they are small spheres, not discs of a size with the planet's bands.
fn moonRad(k: i32) -> f32 {
  if (k == 0) { return 0.042; }
  if (k == 1) { return 0.036; }
  if (k == 2) { return 0.060; }
  return 0.055;
}
fn moonOrb(k: i32) -> f32 {
  if (k == 0) { return 1.75; }
  if (k == 1) { return 2.05; }
  if (k == 2) { return 2.45; }
  return 2.85;
}
// Revolutions per second: periods of 140, 230, 370 and 600 s (real ratio 1 : 2 : 4 : 9.4), calm.
fn moonSpd(k: i32) -> f32 {
  if (k == 0) { return 0.00714; }
  if (k == 1) { return 0.00435; }
  if (k == 2) { return 0.00270; }
  return 0.00167;
}
fn moonPh(k: i32) -> f32 {
  if (k == 0) { return 0.7; }
  if (k == 1) { return 2.4; }
  if (k == 2) { return 4.1; }
  return 5.3;
}

struct MoonBasis {
  e1: vec3f,
  e2: vec3f,
  n: vec3f,
}

// Orbit plane tilted 15 deg from the equatorial plane toward the Sun, so the
// moons cast transits on Jupiter's disc (15 deg still reads as a close ring).
fn moonBasis(L: vec3f) -> MoonBasis {
  let up = vec3f(0.0, 1.0, 0.0);
  let hl = vec3f(L.x, 0.0, L.z);
  let hlLen = length(hl);
  let h = select(vec3f(1.0, 0.0, 0.0), hl / max(hlLen, 1e-5), hlLen > 1e-5);
  let cb = cos(MOON_PLANE_TILT);
  let sb = sin(MOON_PLANE_TILT);
  let n = normalize(up * cb - h * sb);
  let e1 = normalize(cross(h, up));
  let e2 = cross(n, e1);
  var b: MoonBasis;
  b.e1 = e1;
  b.e2 = e2;
  b.n = n;
  return b;
}

fn moonWorld(k: i32, t: f32, L: vec3f) -> vec3f {
  let b = moonBasis(L);
  let a = MOON_PHASE0 + moonPh(k) + t * moonSpd(k) * 6.2831853;
  let orb = moonOrb(k);
  let wob = 0.012 * sin(a * 3.0 + f32(k));
  return b.e1 * (cos(a) * orb) + b.e2 * (sin(a) * orb) + b.n * wob;
}

// Effective solar angular radius for a shadow test at surface point p: the
// physical 0.05 deg disc plus half the pixel footprint in separation space,
// so the sub-pixel physical penumbra is antialiased over ~1 px (pixFoot is
// the surface arc length of one pixel in planet radii, occDist the distance
// from p to the occluder centre).
fn shadowSunAng(pixFoot: f32, occDist: f32) -> f32 {
  let sepPx = 0.5 * pixFoot / max(occDist, 1e-3);
  return sqrt(SUN_ANG_JUPITER * SUN_ANG_JUPITER + SHADOW_SOFT_MOON * SHADOW_SOFT_MOON + sepPx * sepPx);
}

// Jupiter: moon shadows on the cloud tops (all four moons multiply).
fn moonShadowOnPlanet(pWorld: vec3f, L: vec3f, t: f32, pixFoot: f32) -> f32 {
  var sh = 1.0;
  for (var k = 0; k < 4; k = k + 1) {
    let wc = moonWorld(k, t, L);
    let sunAng = shadowSunAng(pixFoot, length(wc - pWorld));
    sh = sh * (1.0 - sphereShadow(pWorld, wc, moonRad(k), L, sunAng));
  }
  return sh;
}

// A moon's surface: Jupiter's shadow (eclipse) plus moon-on-moon shadows.
fn moonShadowOnMoon(pWorld: vec3f, selfK: i32, t: f32, L: vec3f, pixFoot: f32) -> f32 {
  let sunPlanet = shadowSunAng(pixFoot, length(pWorld));
  var sh = 1.0 - sphereShadow(pWorld, vec3f(0.0), 1.0, L, sunPlanet);
  for (var k = 0; k < 4; k = k + 1) {
    if (k != selfK) {
      let wc = moonWorld(k, t, L);
      let sunMoon = shadowSunAng(pixFoot, length(wc - pWorld));
      sh = sh * (1.0 - sphereShadow(pWorld, wc, moonRad(k), L, sunMoon));
    }
  }
  return sh;
}

// --- Earth seen from the Moon ----------------------------------------------------
// Anchored to the camera basis (upper right of the lunar framing, just above the
// limb) so Earth stays visible while the camera orbits slowly around the Moon.
// Distance and radius give a disc ~4.5 deg across: clearly readable, art-scaled
// above the real Moon-from-Earth ratio.
const EARTH_CAM: vec3f = vec3f(0.1241, 0.2863, 0.950); // (right, up, fwd)
const EARTH_DIST: f32 = 25.0;
const EARTH_RAD: f32 = 1.1;

fn earthFromMoon(ro: vec3f, rd: vec3f, L: vec3f, t: f32, pixAng: f32) -> vec4f {
  let eb = normalize(
    normalize(params.camRight.xyz) * EARTH_CAM.x +
      normalize(params.camUp.xyz) * EARTH_CAM.y +
      normalize(params.camFwd.xyz) * EARTH_CAM.z,
  );
  let C = eb * EARTH_DIST;
  let hh = sphereHit(ro, rd, C, EARTH_RAD);
  let mc = sphereCover(ro, rd, C, EARTH_RAD, pixAng);
  if (mc.x <= 0.0) {
    return vec4f(0.0);
  }
  let tt = select(mc.y, hh.x, hh.x > 0.0 && hh.x < 1e8);
  let p = ro + rd * tt;
  let n = normalize(p - C);
  // Earth-fixed frame: pole tilted toward the north, equirect uv, slow spin + fixed phase
  // chosen so Africa/Europe face the Moon at the default framing.
  let pole = normalize(vec3f(-0.20, 0.96, 0.20));
  let eq0 = normalize(cross(pole, vec3f(0.0, 0.0, 1.0)));
  let eq1 = cross(pole, eq0);
  let a = atan2(dot(n, eq1), dot(n, eq0)) + 2.35 + t * 0.006;
  let lat = asin(clamp(dot(n, pole), -1.0, 1.0));
  let uv = vec2f(a / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  let dist2 = length(p - ro);
  let mu = max(dot(n, normalize(ro - p)), 0.0);
  let g = footprint(n, dist2, mu, EARTH_RAD, pixAng);
  // Cloud layer drifts slowly eastward.
  let gc = vec2f(g.x * 1.5, g.y * 1.5);
  let clouds = clamp(textureSampleGrad(cloudsTex, samp, uv + vec2f(t * 0.0012 + 0.03, 0.0), vec2f(gc.x, 0.0), vec2f(0.0, gc.y)).r, 0.0, 1.0);
  let ocean = clamp(textureSampleGrad(oceanTex, samp, uv, vec2f(g.x, 0.0), vec2f(0.0, g.y)).r, 0.0, 1.0);
  let land = textureSampleGrad(dayTex, samp, uv, vec2f(g.x, 0.0), vec2f(0.0, g.y)).rgb;
  let alb = mix(land, vec3f(0.92, 0.95, 0.98), clouds * 0.92);
  let ndl = dot(n, L);
  let lit = smoothstep(-0.08, 0.35, ndl);
  let diff = max(ndl, 0.0);
  // Atmospheric limb: blue Rayleigh glow strongest on the sunlit limb.
  let rim = pow(1.0 - mu, 2.6);
  let atmo = vec3f(0.30, 0.55, 1.0) * rim * (0.45 + 0.75 * lit);
  let spec = pow(max(dot(reflect(-L, n), normalize(ro - p)), 0.0), 42.0) * (1.0 - ocean) * (1.0 - clouds * 0.8);
  let col = alb * (diff * 1.85 + 0.05) * mix(vec3f(1.0), vec3f(1.0, 0.92, 0.82), 0.5)
    + atmo * 0.85
    + vec3f(1.0, 0.96, 0.88) * spec * 0.55;
  let cover = mc.x;
  return vec4f(col * cover, cover);
}

// --- Saturn rings ----------------------------------------------------------------
fn ringU(r: f32) -> f32 {
  return (r - RING_IN) / (RING_OUT - RING_IN);
}

// Ring shadow on the planet: ray from the surface point toward the Sun crossing
// the ring plane inside the ring radii, sampled with the pixel-footprint LOD
// (no moire) and 1 px coverage on the inner/outer edges.
fn ringShadow(pLocal: vec3f, lLocal: vec3f, pixAng: f32, mu: f32, dist: f32) -> f32 {
  if (abs(lLocal.y) < 1e-3) {
    return 0.0;
  }
  let s = -pLocal.y / lLocal.y;
  if (s <= 0.0) {
    return 0.0;
  }
  let q = pLocal + lLocal * s;
  let r = length(q.xz);
  let dr = max(pixAng * dist / max(mu, 0.25) / max(abs(lLocal.y), 0.15), 1.0 / 2048.0);
  let cov = clamp((r - RING_IN) / dr + 0.5, 0.0, 1.0) *
    clamp((RING_OUT - r) / dr + 0.5, 0.0, 1.0);
  if (cov <= 0.0) {
    return 0.0;
  }
  let uc = clamp(ringU(r), 0.0, 1.0);
  let a = clamp(textureSampleGrad(ringTex, samp, vec2f(uc, 0.5),
    vec2f(dr / (RING_OUT - RING_IN), 0.0), vec2f(0.0, 0.0)).a, 0.0, 0.995) * cov;
  let tau = -log(max(1.0 - a, 0.002));
  return 1.0 - exp(-tau / clamp(abs(lLocal.y), 0.2, 1.0));
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let t = params.time;
  let body = i32(params.body + 0.5);
  let ro = params.camPos.xyz;
  let fwd = normalize(params.camFwd.xyz);
  let right = normalize(params.camRight.xyz);
  let up = normalize(params.camUp.xyz);
  let ndc = vec2f(((uv.x * 2.0 - 1.0) - params.lens.x) * params.aspect, (1.0 - uv.y * 2.0) - params.lens.y);
  let rd = normalize(fwd + (right * ndc.x + up * ndc.y) * params.tanHalf);
  let L = normalize(params.sunDir.xyz);
  let lLocal = normalize(toLocal(L));
  // Radians per pixel (uniform control flow).
  let pixAng = abs(dpdy(uv.y)) * 2.0 * params.tanHalf;
  let jitter = hash1(dot(frag.xy, vec2f(0.1031, 0.11369)));

  // Atmosphere shell (airless bodies: zero cost, never marched).
  let hasAtmo = body >= 1;
  let ap = atmoParams(body);
  let hitS = sphereHit(ro, rd, vec3f(0.0), ap.rTop);
  let shellHit = hasAtmo && hitS.x > 0.0 && hitS.x < 1e8;

  // Background (stars, Sun disc and glare) is seen through the limb air: rays
  // that miss the body but cross the shell are bent toward the centre per ray.
  let layer = params.layer > 0.5;
  var skyCol = vec3f(0.0);
  if (!layer) {
    let rdS = select(rd, limbRefract(ro, rd, refrK(body), ap.hR, params.refr, t), hasAtmo);
    skyCol = galaxySky(rdS, t, pixAng, 1.0) * 1.15;

    // Earth in the lunar sky (behind the Moon, lit by the same Sun; crisp sphere edge).
    if (body == 0) {
      let e = earthFromMoon(ro, rd, L, t, pixAng);
      skyCol = mix(skyCol, e.rgb * params.radiance * 0.55, e.a);
    }

    // Sun disc (small, bright, limb-darkened) + glare when looking sunward.
    skyCol = skyCol + sunDisc(rdS, L, 0.012, pixAng, 1.0) * 0.16 * params.radiance;
  }

  // --- Galilean moons (Jupiter) ---
  var bestT = 1e9;
  var moonHit = -1;
  var moonC = 0.0;
  if (body == 2) {
    for (var k = 0; k < 4; k = k + 1) {
      let wc = moonWorld(k, t, L);
      let hh = sphereHit(ro, rd, wc, moonRad(k));
      let mc = sphereCover(ro, rd, wc, moonRad(k), pixAng);
      if (mc.x > 0.0) {
        let tt = select(mc.y, hh.x, hh.x > 0.0 && hh.x < 1e8);
        if (tt < bestT) {
          bestT = tt;
          moonHit = k;
          moonC = mc.x;
        }
      }
    }
  }

  // --- Planet sphere (analytic limb coverage) ---
  let ph = sphereHit(ro, rd, vec3f(0.0), 1.0);
  let pcov = sphereCover(ro, rd, vec3f(0.0), 1.0, pixAng);
  let covP = pcov.x;
  let hitP = ph.x > 0.0 && ph.x < 1e8;
  var planetT = 1e9;
  if (hitP) {
    planetT = ph.x;
  } else if (covP > 0.0) {
    planetT = pcov.y; // tangent distance for partial limb pixels
  }
  var pLocal = vec3f(0.0, 0.0, 1.0);
  if (covP > 0.0) {
    pLocal = toLocal(normalize(ro + rd * planetT));
  }

  // --- Saturn rings: plane intersection, radial lookup ---
  var ringEmit = vec3f(0.0);
  var ringAlpha = 0.0;
  var ringT = 1e9;
  if (body == 3) {
    let roL = toLocal(ro);
    let rdL = normalize(toLocal(rd));
    let dy = abs(rdL.y);
    let denom = select(1.0, rdL.y, dy > 1e-4);
    let tt = -roL.y / denom;
    let q = roL + rdL * tt;
    let r = length(q.xz);
    let u = ringU(r);
    // Exact per-pixel footprint in u (uniform control flow: body is uniform).
    let gx = abs(dpdx(u));
    let gy = abs(dpdy(u));
    let duPix = max(gx + gy, 1e-5);
    // Rings coverage: analytic 1 px coverage on inner and outer edges.
    if (dy > 1e-4 && tt > 0.0 && u > -duPix && u < 1.0 + duPix) {
      let covRing = clamp(u / duPix + 0.5, 0.0, 1.0) *
        clamp((1.0 - u) / duPix + 0.5, 0.0, 1.0);
      let uc = clamp(u, 0.0, 1.0);
      let rs = textureSampleGrad(ringTex, samp, vec2f(uc, 0.5),
        vec2f(gx, 0.0), vec2f(gy, 0.0));
      let a0 = clamp(rs.a, 0.0, 0.995);
      let tau0 = -log(1.0 - a0);
      let mv = abs(rdL.y);
      let ms = abs(lLocal.y);
      // Slant optical depth along the view ray.
      let aEff = 1.0 - exp(-tau0 / clamp(mv, 0.25, 1.0));
      // Planet shadow on the ring: coverage of the Sun's disc by the planet's
      // disc seen from the ring point (extended-sun overlap, widened to the
      // pixel footprint on the ring plane so the edge is antialiased).
      let bs = dot(q, lLocal);
      var shadow = 1.0;
      if (bs < 0.0) {
        let rp = length(q);
        let dm = length(q - lLocal * bs);
        let sep = asin(clamp(dm / max(rp, 1e-4), 0.0, 1.0));
        let occ = asin(clamp(1.0 / max(rp, 1e-4), 0.0, 1.0));
        let pxSep = 0.5 * pixAng * tt / max(abs(rdL.y), 0.05) / max(rp, 0.5);
        let sunAng = sqrt(SUN_ANG_SATURN * SUN_ANG_SATURN + SHADOW_SOFT_RING * SHADOW_SOFT_RING + pxSep * pxSep);
        shadow = 1.0 - discOverlap(sunAng, occ, sep);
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
      // Sunlight reaching the ring attenuated along its own sun path
      // (grazing paths through the limb air redden the penumbra; a path
      // blocked by the planet returns zero, like the geometric shadow).
      light = light * transmittance(sunDepth(q, lLocal, ap), ap);
      ringEmit = light * shadow * RING_GAIN;
      ringAlpha = aEff * covRing;
      ringT = tt;
    }
  }

  // Closest approach to the centre (haze-mask altitude outside the limb).
  let tca = -dot(ro, rd);
  let pc = ro + rd * max(tca, 0.0);
  let dmin = length(pc);

  // --- Planet foreground (only for covered pixels; tangent point at the limb) ---
  var fgCol = vec3f(0.0);
  var fgHaze = 0.0;
  if (covP > 0.0) {
    let nGeo = pLocal;
    let V = normalize(toLocal(ro) - pLocal);
    let mu = max(dot(nGeo, V), 0.0);
    let uvc = uvOf(nGeo);
    let g = footprint(nGeo, planetT, mu, 1.0, pixAng);
    let ndlGeo = dot(nGeo, lLocal);
    var surf = vec3f(0.0);
    // Sunlight at the surface point, attenuated through the atmosphere along
    // the path to the Sun (airless bodies: plain white sunlight).
    var sunTrans = vec3f(1.0);
    if (hasAtmo) {
      let pw = normalize(ro + rd * planetT);
      sunTrans = min(transmittance(sunDepth(pw, L, ap), ap) / zenithT(ap), vec3f(1.0));
    }
    if (body == 0) {
      let alb = texG(lunaTex, uvc, g).rgb * GAIN_LUNA;
      let nrm = heightNormal(lunaHeight, uvc, g, nGeo, RELIEF_LUNA);
      let li = airlessLight(nrm, nGeo, V, lLocal);
      surf = alb * (li * SUN_LIT + NIGHT_AMBIENT) + alb * vec3f(0.35, 0.45, 0.70) * EARTHSHINE;
    } else if (body == 1) {
      let alb = texG(marsTex, uvc, g).rgb * GAIN_MARS;
      let nrm = heightNormal(marsHeight, uvc, g, nGeo, RELIEF_MARS);
      let li = max(dot(nrm, lLocal), 0.0);
      surf = alb * (li * SUN_LIT) * sunTrans + alb * NIGHT_AMBIENT;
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
      let m0 = max(ndlGeo, 0.0);
      var li = pow(m0, k) * pow(max(mu, 0.04), k - 1.0);
      if (body == 2) {
        // Moon shadows on Jupiter's cloud tops (extended-Sun disc overlap).
        let pWorld = toWorldDir(nGeo);
        let pixFoot = pixAng * planetT / max(mu, 0.25);
        li = li * moonShadowOnPlanet(pWorld, L, t, pixFoot);
      }
      if (body == 3) {
        li = li * (1.0 - 0.92 * ringShadow(pLocal, lLocal, pixAng, mu, planetT) * step(0.0, ndlGeo));
      }
      surf = alb * (li * SUN_LIT) * sunTrans + alb * NIGHT_AMBIENT;
    }
    // Heat-haze mask on the disc limb (the atmosphere itself is added below).
    if (hasAtmo) {
      fgHaze = max(fgHaze, HAZE_LIMB * pow(1.0 - clamp(mu, 0.0, 1.0), 6.0));
    }
    var colF = surf * params.radiance * 0.35;
    if (shellHit) {
      let tA = max(hitS.x, 0.0);
      let tB = min(planetT, ringT);
      let at = atmosphere(ro, rd, tA, tB, L, ap, jitter);
      // On the disc the view column is normalised like the sun column (see zenithT).
      let tv = min(at.transmit / zenithT(ap), vec3f(1.0));
      colF = colF * tv + at.inscatter * params.radiance * 0.35;
    }
    fgCol = colF;
  }

  // --- Background / miss path (full shell chord; only where not fully covered) ---
  var bgCol = vec3f(0.0);
  var bgHaze = 0.0;
  if (covP < 0.999) {
    var colB = skyCol;
    if (shellHit) {
      let tA = max(hitS.x, 0.0);
      let tB = min(hitS.y, ringT);
      let at = atmosphere(ro, rd, tA, tB, L, ap, jitter);
      colB = colB * at.transmit + at.inscatter * params.radiance * 0.35;
      // Heat-haze mask on the annulus just outside the limb, fading with the
      // closest-approach altitude (the glow itself is raymarched below).
      let hm = ap.hR;
      let h = max(dmin - 1.0, 0.0);
      let lit = smoothstep(-0.30, 0.45, dot(pc / max(dmin, 1e-4), L));
      let fade = 1.0 - smoothstep(5.0 * hm, 9.0 * hm, h);
      bgHaze = max(bgHaze, ap.hazeMask * exp(-h / (1.4 * hm)) * (0.45 + 0.55 * lit) * fade);
    }
    bgCol = colB;
  }

  // --- Planet limb: blend foreground (surface) and background (miss) by coverage ---
  var col = bgCol;
  var haze = bgHaze;
  if (covP >= 0.999) {
    col = fgCol;
    haze = fgHaze;
  } else if (covP > 0.0) {
    col = mix(bgCol, fgCol, covP);
    haze = mix(bgHaze, fgHaze, covP);
  }

  // Occluder coverage for a layer tile: planet disc, then front rings and moons.
  var occl = covP;

  // Rings in front of whatever is behind them (planet, atmosphere or sky).
  if (ringT < 1e8 && ringT < planetT) {
    let ra = clamp(ringAlpha, 0.0, 1.0);
    col = mix(col, ringEmit * params.radiance * 0.9, ra);
    haze = haze * (1.0 - ra);
    occl = occl * (1.0 - ra) + ra;
  }

  // Moons: opaque, in front of everything behind them (analytic limb coverage).
  if (moonHit >= 0 && bestT < planetT) {
    let k = moonHit;
    let wc = moonWorld(k, t, L);
    let pw = ro + rd * bestT;
    let nw = normalize(pw - wc);
    let nl = normalize(toLocal(nw));
    let Vm = normalize(toLocal(ro - pw));
    let mum = max(dot(nl, Vm), 0.0);
    let gm = footprint(nl, bestT, mum, moonRad(k), pixAng);
    let alb = moonAlbedo(k, uvOf(nl), gm) * GAIN_MOON;
    var li = airlessLight(nl, nl, Vm, lLocal);
    // Limb darkening: the moons read as lit spheres, not flat discs (plus the crisp terminator).
    li = li * (0.52 + 0.48 * pow(max(dot(nl, Vm), 0.0), 0.38));
    // Eclipses (Jupiter's shadow on the moon) + moon-on-moon shadows.
    let pWorld = wc + nw * moonRad(k);
    let pixFootM = pixAng * bestT / max(mum, 0.25);
    li = li * moonShadowOnMoon(pWorld, k, t, L, pixFootM);
    // Jupiter-shine: light Jupiter reflects onto the moon's side facing it.
    let pc = vec3f(0.0);
    let toJ = normalize(pc - wc);
    let facing = max(dot(nw, toJ), 0.0);
    let phaseJ = 0.5 + 0.5 * dot(-toJ, L);
    let jshine = JSHINE * facing * phaseJ;
    // Faint unlit-limb rim so the disc never vanishes against the sky.
    let rim = pow(1.0 - mum, 3.0) * 0.012 * SUN_LIT;
    let moonCol =
      (alb * (li * SUN_LIT + MOON_AMBIENT + jshine * SUN_LIT) + rim) * params.radiance * 0.35;
    col = mix(col, moonCol, moonC);
    haze = haze * (1.0 - moonC);
    occl = occl * (1.0 - moonC) + moonC;
  }

  if (layer) {
    // lens.z: outer radius of the tile's radial fade; 0 = none (the tile covers the viewport).
    var fade = 1.0;
    if (params.lens.z > 0.0) {
      let d = length(ndc);
      fade = 1.0 - smoothstep(0.72 * params.lens.z, params.lens.z, d);
    }
    // lens.w: near-camera opacity of the map tile (0 = unset, fully opaque).
    fade = fade * select(1.0, params.lens.w, params.lens.w > 0.0);
    return vec4f(col * fade, occl * fade);
  }
  return vec4f(col, haze);
}
