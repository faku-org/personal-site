// Shared pure helpers: blackbody colour, procedural starfield sampled by
// direction (stars carry a temperature and a magnitude), rotations, camera ray.

import { hash2, hash3 } from "@vgpu/wgsl-std/hash";
import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";

// Deep space floor, linear light (kept almost black: the HDR range is for the stars).
export const spaceColor: vec3f = vec3f(0.0006, 0.0009, 0.0022);

// FTL relativistic observer. ftlBeta = top speed (fraction of c) at full
// velocity and full Distorsion; it was 0.82, which squeezed every star into a
// ball in the centre. Aberration (cos t' = (cos t + beta) / (1 + beta cos t))
// compresses the field toward the axis by sqrt((1 - beta) / (1 + beta)) there.
// ftlMag() re-expands the screen angle (t'' = ftlMag * t') so only
// ftlAberrOuter of that compression is kept near the axis: the centre keeps its
// long rushing streaks, the outer field is bent and stretched toward the
// edges (where the warp wall is), and the colour/beaming stay physical.
export const ftlBeta: f32 = 0.45;
const ftlAberrOuter: f32 = 0.4;
export fn ftlMag(beta: f32) -> f32 {
  return pow((1.0 + beta) / (1.0 - beta), 0.5 * (1.0 - ftlAberrOuter));
}
// Intensity beaming of the FTL starfields: D^2 (instead of D^3), clamped, so the
// blue/bright side ahead and the dim red edges stay subtle.
export fn ftlBeam(dop: f32) -> f32 {
  return clamp(dop * dop, 0.4, 1.9);
}

fn srgbToLin(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}

// Temperature (K) -> linear sRGB chromaticity, max channel 1. Fit of the
// CIE 1931 blackbody locus (Helland), decoded from sRGB to linear.
export fn blackbody(kelvin: f32) -> vec3f {
  let t = clamp(kelvin, 1000.0, 40000.0) / 100.0;
  var r = 1.0;
  var g = 0.0;
  var b = 1.0;
  if (t <= 66.0) {
    g = 0.39008157 * log(t) - 0.63184144;
    if (t <= 19.0) {
      b = 0.0;
    } else {
      b = 0.54320679 * log(t - 10.0) - 1.19625409;
    }
  } else {
    r = 1.29293619 * pow(t - 60.0, -0.1332047592);
    g = 1.12989086 * pow(t - 60.0, -0.0755148492);
  }
  return srgbToLin(clamp(vec3f(r, g, b), vec3f(0.0), vec3f(1.0)));
}

// Blackbody seen by a camera white-balanced to `white` K. Max channel 1.
export fn blackbodyWB(kelvin: f32, white: f32) -> vec3f {
  let c = blackbody(kelvin) / max(blackbody(white), vec3f(1e-3));
  return c / max(c.r, max(c.g, c.b));
}

export fn rotY(p: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}

// Rodrigues rotation of v about a unit axis.
export fn rotAxis(v: vec3f, axis: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

// Pinhole camera at (0,0,dist) looking down -z. uv.y = 0 is the top of the image.
export fn cameraRay(uv: vec2f, aspect: f32, tanHalf: f32) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return normalize(vec3f(ndc.x * aspect * tanHalf, ndc.y * tanHalf, -1.0));
}

// fBm on perlin3d remapped to roughly [-1, 1] (perlin sigma is ~0.26).
export fn fbm3(p: vec3f, octaves: i32) -> f32 {
  var sum = 0.0;
  var amp = 0.5;
  var q = p;
  for (var i = 0; i < octaves; i = i + 1) {
    sum = sum + amp * perlin3d(q);
    q = q * 2.03 + vec3f(1.7, 9.2, 3.1);
    amp = amp * 0.5;
  }
  return sum * 2.6;
}

// Star temperature: most stars are K/G/M, a few hot O/B ones.
fn starTemp(h: f32) -> f32 {
  return mix(2900.0, 11000.0, pow(h, 2.2)) + 22000.0 * pow(h, 30.0);
}

// --- Procedural stars: round, seam-free.
// Equal-area cells on the sphere (longitude x sin(latitude)), in a grid frame
// whose pole is off the usual views. Longitude wraps (no seam); every star is a
// unit vector and its distance to the pixel direction is the chord length, so
// the profile is isotropic at any latitude and zoom (no cross or square from a
// separable product). Profile: Gaussian core (pixel box integrated as extra
// variance px^2 * GAUSS_PX, flux conserving) plus a faint Moffat halo, the way a
// lens spreads a very bright point. Stars carry a blackbody colour.
const GRID_X: vec3f = vec3f(-0.761015, -0.648734, 0.0);
const GRID_Y: vec3f = vec3f(0.519351, -0.609239, 0.599251);
const GRID_Z: vec3f = vec3f(-0.388755, 0.456039, 0.800561);
const GAUSS_PX: f32 = 0.18;   // box footprint -> Gaussian variance (0.42 px std)
const HALO_AMP: f32 = 0.03;   // halo peak relative to the core
const HALO_R: f32 = 0.04;     // halo cut-off, radians
const TAU: f32 = 6.28318531;

// How much a real star is already at this direction in the map (excess of the
// texel over its neighbourhood). The procedural star is hidden there so map and
// procedural layers never double the same star.
fn mapStarness(dirW: vec3f, tex: texture_2d<f32>, smp: sampler) -> f32 {
  let uv = skyUV(dirW);
  let a = textureSampleLevel(tex, smp, uv, 1.0).rgb;
  let b = textureSampleLevel(tex, smp, uv, 4.0).rgb;
  return max(dot(a - b * 1.2, vec3f(0.2126, 0.7152, 0.0722)), 0.0);
}

fn starLayer(
  dir: vec3f, g: vec3f, cellRad: f32, prob: f32, seed: f32, sigma: f32, peak: f32, px: f32,
  minMag: f32, hasMap: f32, tex: texture_2d<f32>, smp: sampler, dop: f32,
) -> vec3f {
  let n = max(round(TAU / cellRad), 8.0);
  let dphi = TAU / n;
  let m = max(round(2.0 / dphi), 4.0);
  let dz = 2.0 / m;
  let bi = floor((atan2(g.x, g.z) + 3.14159265) / dphi);
  let bj = clamp(floor((g.y + 1.0) / dz), 0.0, m - 1.0);
  // Around the grid pole the ring cells get narrow: look further along it.
  let ni = select(1, 4, abs(g.y) > 0.985);
  let se2 = sigma * sigma + GAUSS_PX * px * px;
  let amp = sigma * sigma / se2;
  let rh2 = 6.25 * se2;
  let rmax2 = HALO_R * HALO_R;
  var acc = vec3f(0.0);
  for (var i = -ni; i <= ni; i = i + 1) {
    let iu = bi + f32(i);
    let iw = iu - n * floor(iu / n);
    for (var j = -1; j <= 1; j = j + 1) {
      let jj = bj + f32(j);
      if (jj < 0.0 || jj > m - 1.0) {
        continue;
      }
      let h = hash3(vec3f(iw, jj, seed));
      if (h.z > prob) {
        continue;
      }
      // Power-law magnitudes: many faint stars, a handful of bright ones.
      let mag = 0.02 + peak * pow(h.y, 9.0);
      if (mag < minMag) {
        continue;
      }
      let h2 = hash2(vec2f(iw, jj) + vec2f(seed * 7.0, 13.0));
      let zc = (jj + 0.12 + 0.76 * h2.y) * dz - 1.0;
      let pc = (iu + 0.12 + 0.76 * h2.x) * dphi - 3.14159265;
      let sc = sqrt(max(1.0 - zc * zc, 0.0));
      let d = g - vec3f(sc * sin(pc), zc, sc * cos(pc));
      let r2 = dot(d, d);
      if (r2 > rmax2) {
        continue;
      }
      var vis = 1.0;
      if (hasMap > 0.5) {
        let sw = GRID_X * (sc * sin(pc)) + GRID_Y * zc + GRID_Z * (sc * cos(pc));
        vis = 1.0 - smoothstep(0.03, 0.18, mapStarness(sw, tex, smp));
      }
      let w = 1.0 - r2 / rmax2;
      let core = exp(-r2 / (2.0 * se2));
      let halo = HALO_AMP * w * w * inverseSqrt(pow(1.0 + r2 / rh2, 3.0));
      var col = blackbodyWB(clamp(starTemp(h.x) * dop, 1000.0, 40000.0), 6500.0);
      col = mix(col, vec3f(1.0), 0.3 * smoothstep(0.6, 3.0, mag));
      acc = acc + col * (mag * vis * amp * (core + halo));
    }
  }
  return acc;
}

// --- Real sky map: NASA SVS Deep Star Maps 2020 (Gaia DR2), celestial
// equirectangular, sRGB WebP sampled by CPU-generated mips. The rows rotate
// the world view direction into the map frame so the Milky Way band crosses
// the default views diagonally (galactic centre near the FTL view centre, the
// band still crossing Jupiter's sky).
// Map frame: q = (cos dec cos ra, sin dec, cos dec sin ra), RA 0 at u = 0.5
// and increasing to the left, north at v = 0.
const SKY_ROW0: vec3f = vec3f(-0.867975, 0.463216, 0.179054);
const SKY_ROW1: vec3f = vec3f(-0.360934, -0.835985, 0.413291);
const SKY_ROW2: vec3f = vec3f(0.341082, 0.294175, 0.892839);
// HDR scale for the linearized map: the dust and band stay faint, well below
// the planets' night side and below bloom, while still reading as sky.
export const skyStrength: f32 = 0.52;
// Tone of the map (linear light). The raw map has a grey floor (median 0.0075);
// a black point puts true black between stars, a soft gamma lifts the band and
// dust against it, and a quadratic punch pushes the brightest texels (the real
// bright stars, clipped at 1.0 in 8 bit) into HDR so they bloom a little.
const SKY_BLACK: f32 = 0.0016;
const SKY_GAMMA: f32 = 0.88;
const SKY_PUNCH: f32 = 2.2;
const SKY_SAT: f32 = 1.18;
const SKY_TAP: f32 = 0.62;    // texels, pentagon tap radius near 1:1

fn skyUV(dir: vec3f) -> vec2f {
  let q = vec3f(dot(SKY_ROW0, dir), dot(SKY_ROW1, dir), dot(SKY_ROW2, dir));
  let ra = atan2(q.z, q.x);
  let dec = asin(clamp(q.y, -1.0, 1.0));
  return vec2f(0.5 - ra * 0.15915494309, 0.5 - dec * 0.31830988618);
}

// The texture is rgba8unorm-srgb, so textureSampleLevel returns linear light.
// LOD follows the pixel footprint px (texels per radian = width / 2pi).
fn skyMap(dir: vec3f, px: f32, tex: texture_2d<f32>, smp: sampler) -> vec4f {
  let uv = skyUV(dir);
  let dims = vec2f(textureDimensions(tex, 0));
  let lod = max(log2(max(px * dims.x * 0.15915494309, 1.0)), 0.0);
  var t = textureSampleLevel(tex, smp, uv, lod);
  if (lod < 1.0) {
    // Near 1:1 a one-texel star under bilinear filtering is a cross or a 2x2
    // square, and four diagonal taps only trade it for an X. Five taps on a
    // regular pentagon (odd symmetry: no tap pair lines up with the texel grid
    // or its diagonals) average to a round, soft point (~0.55 texel std); the
    // spread fades out as the mips take over.
    let o = SKY_TAP * (1.0 - lod) / dims;
    t = 0.2 * (
      textureSampleLevel(tex, smp, uv + o * vec2f(0.9511, 0.3090), lod) +
      textureSampleLevel(tex, smp, uv + o * vec2f(0.0000, 1.0000), lod) +
      textureSampleLevel(tex, smp, uv + o * vec2f(-0.9511, 0.3090), lod) +
      textureSampleLevel(tex, smp, uv + o * vec2f(-0.5878, -0.8090), lod) +
      textureSampleLevel(tex, smp, uv + o * vec2f(0.5878, -0.8090), lod)
    );
  }
  let lum = dot(t.rgb, vec3f(0.2126, 0.7152, 0.0722));
  let u = max(lum - SKY_BLACK, 0.0);
  let f = pow(u, SKY_GAMMA) + SKY_PUNCH * u * u;
  let chroma = mix(vec3f(lum), t.rgb, SKY_SAT);
  return vec4f(max(chroma, vec3f(0.0)) * (f / max(lum, 1e-5)), t.a);
}

// dir: unit view direction. sigmaMul > 1 widens stars where the lens
// compresses the mapping so they do not fall between pixels. px is the
// angular footprint of one pixel (radians, in the same space as sigma): each
// star is integrated over the pixel box so nothing sparkles or crawls at
// sub-pixel scale. HDR output: the brightest stars exceed 1 and pick up bloom.
// mapTex is the sky map (or a 1x1 black placeholder whose alpha is 0, which
// turns it off and leaves the full procedural starfield).
export fn starfield(
  dir: vec3f, sigmaMul: f32, px: f32, mapTex: texture_2d<f32>, mapSamp: sampler,
) -> vec3f {
  let g = vec3f(dot(GRID_X, dir), dot(GRID_Y, dir), dot(GRID_Z, dir));
  let fp = max(px, 0.0);
  let sky = skyMap(dir, fp, mapTex, mapSamp);
  let hasMap = sky.a;
  var c = sky.rgb * skyStrength;
  if (hasMap > 0.5) {
    // The map carries the faint stars; only the brightest procedural ones stay
    // (crisp, round, with a PSF halo, and they bloom).
    c = c + starLayer(dir, g, 0.075, 0.55, 1.0, 0.0010 * sigmaMul, 4.0, fp, 0.12, hasMap, mapTex, mapSamp, 1.0);
  } else {
    c = c + starLayer(dir, g, 0.075, 0.55, 1.0, 0.0010 * sigmaMul, 4.0, fp, 0.0, 0.0, mapTex, mapSamp, 1.0);
    c = c + starLayer(dir, g, 0.032, 0.55, 2.0, 0.00085 * sigmaMul, 0.8, fp, 0.0, 0.0, mapTex, mapSamp, 1.0);
    c = c + starLayer(dir, g, 0.015, 0.45, 3.0, 0.0007 * sigmaMul, 0.25, fp, 0.0, 0.0, mapTex, mapSamp, 1.0);
  }
  return c;
}

// Atmospheric limb refraction of the BACKGROUND, per ray (never a screen-space
// resample, so nothing in the foreground is bent). A ray that misses the solid
// unit sphere centred at the origin but crosses its air is deflected toward the
// centre by delta = K * exp(-h / H), h = altitude of its closest approach. The
// returned direction is where that light really came from: sample the stars and
// the Sun with it, keep the geometry on `rd`. A disc behind the limb is lifted
// most at its bottom edge (flattened), the way ISS photos show the setting Sun.
// Scintillation: below ~1-2 H the deflection gets a small time-varying noise that
// is elongated ALONG the limb (slow along the tangent, fast with altitude), so
// it reads as layered shimmer parallel to the limb, never as radial streaks.
// K in radians, H in body radii, strength = cfg.hazeStrength (0 = none).
export fn limbRefract(ro: vec3f, rd: vec3f, K: f32, H: f32, strength: f32, time: f32) -> vec3f {
  let tca = -dot(ro, rd);
  if (tca <= 0.0 || strength <= 0.0 || K <= 0.0) {
    return rd;
  }
  let pc = ro + rd * tca;
  let dmin = length(pc);
  let h = dmin - 1.0;
  if (h <= 0.0 || h > 9.0 * H) {
    return rd;
  }
  let u = pc / dmin; // radial "up" at the closest-approach point (perpendicular to rd)
  var delta = K * exp(-h / H);
  let w = 1.0 - smoothstep(0.5 * H, 2.0 * H, h);
  if (w > 0.0) {
    // Limb frame around the camera -> centre axis; the angle around it is the
    // along-limb coordinate (encoded as a circle: no atan2 seam).
    let c = normalize(-ro);
    let e1 = normalize(cross(c, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-5, 0.0, 0.0));
    let e2 = cross(c, e1);
    let ring = normalize(vec2f(dot(u, e1), dot(u, e2)) + vec2f(1e-6, 0.0));
    let kT = 1.0 / (4.0 * H); // along the limb: cells ~4 H long
    let kH = 1.5 / H;         // with altitude: cells ~H/1.5 tall (6:1, parallel to the limb)
    let q = vec3f(ring * kT, h * kH + time * 0.9);
    let n = clamp(perlin3d(q) * 2.6, -1.0, 1.0);
    delta = delta * (1.0 + 0.35 * n * w);
  }
  delta = delta * strength;
  return normalize(rd * cos(delta) - u * sin(delta));
}

// Small, very bright limb-darkened Sun disc with a soft bloom halo when looking
// sunward. `dir` is the background direction (after limbRefract), `L` the unit
// direction to the Sun, `angRad` the angular radius (radians), `pixAng` the
// pixel footprint. `glareMul` scales the halo relative to the disc.
export fn sunDisc(dir: vec3f, L: vec3f, angRad: f32, pixAng: f32, glareMul: f32) -> vec3f {
  let c = clamp(dot(dir, L), -1.0, 1.0);
  let ang = acos(c);
  if (ang > 0.5) {
    return vec3f(0.0);
  }
  let aa = max(pixAng * 1.5, angRad * 0.12);
  let q = ang / angRad;
  let cov = 1.0 - smoothstep(1.0 - aa / angRad, 1.0 + aa / angRad, q);
  // Eddington limb darkening: I(mu) = 1 - u(1 - mu), u = 0.62, plus a small cubic term.
  let mu = sqrt(max(1.0 - min(q * q, 1.0), 0.0));
  let om = 1.0 - mu;
  let lim = 1.0 - 0.62 * om - 0.12 * om * om * om;
  let disc = cov * lim * 26.0;
  let fade = 1.0 - smoothstep(0.20, 0.44, ang);
  let halo = (9.0 * exp(-pow(ang / 0.035, 2.0)) + 0.45 * exp(-pow(ang / 0.22, 2.0))) * fade;
  return vec3f(1.0, 0.93, 0.82) * (disc + halo * glareMul);
}

// Neutron-star body frame: m = magnetic axis (inclined from the spin axis),
// p1/p2 complete the basis. All three rotate rigidly about omega with the star.
export struct BodyFrame {
  m: vec3f,
  p1: vec3f,
  p2: vec3f,
}

export fn bodyFrame(omega: vec3f, incl: f32) -> BodyFrame {
  let e1 = normalize(cross(omega, vec3f(0.0, 0.0, 1.0)));
  let m0 = cos(incl) * omega + sin(incl) * e1;
  let p1 = -sin(incl) * omega + cos(incl) * e1;
  var f: BodyFrame;
  f.m = m0;
  f.p1 = p1;
  f.p2 = cross(m0, p1);
  return f;
}

// FTL Doppler-shifted starfield: same layers as starfield(), but the observed
// Doppler factor `dop` shifts each star's blackbody temperature (blue-shifted
// ahead, red-shifted behind) and `beam` carries the relativistic intensity
// beaming (ftlBeam, clamped by the caller). The sky map is a photograph, so it only
// gets the blackbody tint ratio at 6500 K and the same beam.
export fn starfieldDoppler(
  dir: vec3f, sigmaMul: f32, px: f32, mapTex: texture_2d<f32>, mapSamp: sampler,
  dop: f32, beam: f32,
) -> vec3f {
  let g = vec3f(dot(GRID_X, dir), dot(GRID_Y, dir), dot(GRID_Z, dir));
  let fp = max(px, 0.0);
  let sky = skyMap(dir, fp, mapTex, mapSamp);
  let hasMap = sky.a;
  let mapTint = blackbodyWB(clamp(6500.0 * dop, 1000.0, 40000.0), 6500.0);
  var c = sky.rgb * skyStrength * mapTint;
  if (hasMap > 0.5) {
    c = c + starLayer(dir, g, 0.075, 0.55, 1.0, 0.0010 * sigmaMul, 4.0, fp, 0.12, hasMap, mapTex, mapSamp, dop);
  } else {
    c = c + starLayer(dir, g, 0.075, 0.55, 1.0, 0.0010 * sigmaMul, 4.0, fp, 0.0, 0.0, mapTex, mapSamp, dop);
    c = c + starLayer(dir, g, 0.032, 0.55, 2.0, 0.00085 * sigmaMul, 0.8, fp, 0.0, 0.0, mapTex, mapSamp, dop);
    c = c + starLayer(dir, g, 0.015, 0.45, 3.0, 0.0007 * sigmaMul, 0.25, fp, 0.0, 0.0, mapTex, mapSamp, dop);
  }
  return c * beam;
}

// --- Procedural galaxy backdrop -------------------------------------------------
// Moderate Milky Way band with dust lanes and twinkling point stars. Used by the
// system map and the body scenes' backgrounds (procedural, no sky-map texture).
// Extensible: time drives twinkle/animation, px is the angular pixel footprint
// (radians) for analytic pixel coverage, sigmaMul widens stars where the lens
// compresses the mapping so they do not fall between pixels.
fn galaxyStarLayer(
  dir: vec3f, g: vec3f, cellRad: f32, prob: f32, seed: f32, sigma: f32, peak: f32,
  px: f32, sigmaMul: f32, time: f32,
) -> vec3f {
  let n = max(round(TAU / cellRad), 8.0);
  let dphi = TAU / n;
  let m = max(round(2.0 / dphi), 4.0);
  let dz = 2.0 / m;
  let bi = floor((atan2(g.x, g.z) + 3.14159265) / dphi);
  let bj = clamp(floor((g.y + 1.0) / dz), 0.0, m - 1.0);
  // Around the grid pole the ring cells get narrow: look further along it.
  let ni = select(1, 4, abs(g.y) > 0.985);
  let s0 = sigma * sigmaMul;
  let se2 = s0 * s0 + GAUSS_PX * px * px;
  let amp = (s0 * s0) / se2;
  let inv2 = 0.5 / se2;
  let rmax2 = 6.25 * se2;
  let haloR = max(s0 * 6.0, 1e-5);
  var acc = vec3f(0.0);
  for (var i = -ni; i <= ni; i = i + 1) {
    let iu = bi + f32(i);
    let iw = iu - n * floor(iu / n);
    for (var j = -1; j <= 1; j = j + 1) {
      let jj = bj + f32(j);
      if (jj < 0.0 || jj > m - 1.0) {
        continue;
      }
      let h = hash3(vec3f(iw, jj, seed));
      if (h.z > prob) {
        continue;
      }
      let mag = 0.015 + peak * pow(h.y, 8.0);
      let h2 = hash2(vec2f(iw, jj) + vec2f(seed * 5.0, 17.0));
      let h3 = hash2(vec2f(iw, jj) + vec2f(seed * 11.0, 3.0));
      let zc = (jj + 0.12 + 0.76 * h2.y) * dz - 1.0;
      let pc = (iu + 0.12 + 0.76 * h2.x) * dphi - 3.14159265;
      let sc = sqrt(max(1.0 - zc * zc, 0.0));
      let d = g - vec3f(sc * sin(pc), zc, sc * cos(pc));
      let r2 = dot(d, d);
      if (r2 > rmax2) {
        continue;
      }
      // Gentle twinkle, each star at its own frequency and phase.
      let tw = 0.82 + 0.18 * sin(time * (1.2 + 3.4 * h3.x) + TAU * h3.y);
      let core = exp(-r2 * inv2);
      var halo = 0.0;
      if (peak > 0.9) {
        halo = 0.03 * exp(-sqrt(r2) / haloR);
      }
      var col = blackbodyWB(starTemp(h.x), 6500.0);
      col = mix(col, vec3f(1.0), 0.25 * smoothstep(0.5, 2.5, mag));
      acc = acc + col * (mag * amp * tw * (core + halo));
    }
  }
  return acc;
}

export fn galaxySky(dir: vec3f, time: f32, px: f32, sigmaMul: f32) -> vec3f {
  let d = normalize(dir);
  // Galactic frame: plane normal, in-plane longitude basis and the core direction.
  let N = normalize(vec3f(0.76, 0.64, -0.06));
  let E = normalize(cross(vec3f(0.0, 1.0, 0.0), N));
  let F = cross(N, E);
  let C0 = vec3f(-0.45, -0.62, -0.64);
  let C = normalize(C0 - N * dot(C0, N));
  let b = dot(d, N);
  let lon = atan2(dot(d, F), dot(d, E));
  let core = pow(max(dot(d, C), 0.0), 5.0);
  // Band profile: moderate width, a little wider near the core; soft outer glow.
  let w = 0.105 + 0.03 * core;
  let bandEnv = exp(-(b * b) / (w * w));
  let wideEnv = exp(-(b * b) / (0.26 * 0.26));
  // Large-scale cloud structure along the band and finer clumps.
  let c1 = fbm3(d * 3.2, 3);
  let c2 = fbm3(d * 8.5 + vec3f(4.1, 1.7, 2.3), 3);
  let cloud = smoothstep(-0.55, 0.55, c1) * (0.55 + 0.45 * smoothstep(-0.5, 0.5, c2));
  // Dark dust lanes hugging the plane, warped so they snake along it.
  let warp = fbm3(d * 5.0 + vec3f(2.0, 7.0, 1.0), 2);
  let lanePos = b + warp * 0.035 * sin(lon * 1.3 + 0.6);
  let lane = exp(-(lanePos * lanePos) / (0.035 * 0.035));
  let dustN = fbm3(d * 11.0 + vec3f(9.0, 3.0, 5.0), 3);
  let dust = smoothstep(0.05, 0.55, dustN) * lane;
  let band = bandEnv * cloud * (1.0 - 0.62 * dust);
  let haloBand = wideEnv * (0.35 + 0.25 * cloud) * (1.0 - 0.3 * dust);
  // Colours: warm core, cooler outer arms.
  let warm = mix(vec3f(0.60, 0.70, 0.95), vec3f(1.0, 0.82, 0.62), clamp(core * 1.35, 0.0, 1.0));
  var col = spaceColor * 0.7;
  col = col + warm * (band * (0.040 + 0.055 * core) + haloBand * 0.010);
  // Faint emission knots along the band.
  let knots = pow(max(c2, 0.0), 3.0) * bandEnv * (0.6 + 0.8 * core);
  col = col + vec3f(0.72, 0.76, 0.95) * knots * 0.020;
  // Point stars: dense faint dust + sparser brighter ones, gently twinkling.
  let g = vec3f(dot(GRID_X, d), dot(GRID_Y, d), dot(GRID_Z, d));
  let fp = max(px, 0.0);
  let dens = 0.65 + 0.35 * bandEnv;
  col = col + galaxyStarLayer(d, g, 0.060, 0.42 * dens, 1.0, 0.00105, 2.2, fp, sigmaMul, time);
  col = col + galaxyStarLayer(d, g, 0.027, 0.50 * dens, 2.0, 0.00080, 0.85, fp, sigmaMul, time);
  col = col + galaxyStarLayer(d, g, 0.014, 0.36 * dens, 3.0, 0.00058, 0.30, fp, sigmaMul, time);
  return col;
}
