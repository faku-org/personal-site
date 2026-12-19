// System map: the Sun on the right and the route's stops in order toward the left,
// each on its own visible orbit arc. Pure screen-space composition driven by the
// layout buffer (scene/src/map.ts): positions and radii are isotropic NDC units
// (x in [-aspect, aspect], y in [-1, 1]) so the same layout serves hit-testing and labels.
//
// It reads as a 3D system, not stickers: the view looks down on the ecliptic at the angle the
// orbit ellipses imply (sin(elevation) = ry / rx), every body is lit from the Sun's real 3D
// direction for its place on its orbit (so the side facing the Sun is day, the rest is night),
// the Sun is the largest body by far, the half of each orbit nearer the viewer passes in front
// of the Sun's disc, and Saturn and its ring shadow each other.

import { starfield, spaceColor, fbm3 } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  selected: f32, // index in MAP_BODIES (0 = Sun): the stop you are at
  highlight: f32, // index under the pointer / focused in the route (-1 none)
  moon: f32, // Luna's visibility 0..1: it only shows close to Earth (scene/src/api/adapter.ts)
  pad0: f32, // sky lens: tan(half the vertical field of view)
  pad1: f32,
  pad2: f32,
}
@group(0) @binding(0) var<uniform> params: Params;
// Two vec4f per body: (x, y, r, index), (orbit, rx, ry, w). orbit: 0 none, 1 around the Sun,
// 2 around Earth (Luna). The Sun's w is the map pan (iso units, y up). The body always lies on its ellipse (scene/src/map.ts builds it so).
@group(0) @binding(1) var<storage, read> bodies: array<vec4f>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var skyTex: texture_2d<f32>;
@group(0) @binding(4) var skySamp: sampler;
@group(0) @binding(5) var dayTex: texture_2d<f32>;
@group(0) @binding(6) var oceanTex: texture_2d<f32>;
@group(0) @binding(7) var cloudsTex: texture_2d<f32>;
@group(0) @binding(8) var marsTex: texture_2d<f32>;
@group(0) @binding(9) var jupiterTex: texture_2d<f32>;
@group(0) @binding(10) var saturnTex: texture_2d<f32>;
@group(0) @binding(11) var neptuneTex: texture_2d<f32>;
@group(0) @binding(12) var lunaTex: texture_2d<f32>;
@group(0) @binding(13) var ringTex: texture_2d<f32>;

const PI: f32 = 3.14159265;
const N: i32 = 9;
// Saturn: ring tilt on screen, inner / outer ring radius. The ring opening follows the view (below).
const SAT_TILT: f32 = -0.24;
const RING_IN: f32 = 1.24;
const RING_OUT: f32 = 2.32;
// Night side: almost black, just enough to keep the silhouette against the Milky Way.
const AMBIENT: f32 = 0.012;

// The view's elevation over the ecliptic (radians), from Earth's orbit squash (ry / rx).
fn viewElevation() -> f32 {
  let M = bodies[3];
  return asin(clamp(M.z / max(M.y, 1e-4), 0.0, 1.0));
}

// Axis roll for a planet: its north pole tips toward the viewer by the view's elevation plus its own
// axial tilt (as seen in this view), so bands and caps follow the tilted plane of the orbits.
fn poleRoll(e: f32, tilt: f32) -> f32 {
  return -min(e + tilt, 1.4);
}

// Saturn's ring opening: the view's elevation plus or minus part of Saturn's 27 degree axial tilt
// (its season): added in the low landscape view, taken off in the steep portrait one, so the ring
// keeps a classic three-quarter opening in both.
fn ringOpen() -> vec2f {
  let e = viewElevation();
  let o = clamp(select(e - 0.45, e + 0.2, e < 0.7), 0.2, 1.3);
  return vec2f(sin(o), cos(o));
}

fn sphereUV(n: vec3f, spin: f32, roll: f32) -> vec2f {
  let ct = cos(roll);
  let st = sin(roll);
  var v = vec3f(n.x, ct * n.y - st * n.z, st * n.y + ct * n.z);
  let cs = cos(spin);
  let ss = sin(spin);
  v = vec3f(cs * v.x + ss * v.z, v.y, -ss * v.x + cs * v.z);
  let lon = atan2(v.z, v.x);
  let lat = asin(clamp(v.y, -1.0, 1.0));
  return vec2f(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
}

fn tex(tex: texture_2d<f32>, uv: vec2f) -> vec3f {
  return textureSampleLevel(tex, samp, uv, 1.0).rgb;
}

// Approximate iso-space distance to an axis-aligned ellipse ring (first-order, |d - 1| / |grad d|).
fn orbitCover(p: vec2f, c: vec2f, rx: f32, ry: f32, width: f32) -> f32 {
  let q = (p - c) / vec2f(rx, ry);
  let d = length(q);
  let dn = max(d, 1e-4);
  let g = length((q / dn) / vec2f(rx, ry));
  let dist = abs(d - 1.0) / max(g, 1e-7);
  return 1.0 - smoothstep(width * 0.55, width * 1.45, dist);
}

// Orbit brightness along the ellipse: a faint full ring plus a trail that fades behind the body
// (bodies move counter-clockwise, y up), so each arc reads as that body's path, not as a grid line.
fn orbitTrail(p: vec2f, c: vec2f, b: vec2f, rx: f32, ry: f32) -> f32 {
  let ap = atan2((p.y - c.y) / ry, (p.x - c.x) / rx);
  let ab = atan2((b.y - c.y) / ry, (b.x - c.x) / rx);
  let behind = fract((ab - ap) / (2.0 * PI));
  let ahead = 1.0 - behind;
  return 0.022 + 0.3 * exp(-behind * 4.0) * (1.0 - exp(-ahead * 160.0));
}

// Selection ring (double, the halo's language) or hover ring (single, softer) around a disc. The
// gap is capped so the giant Sun's ring hugs its limb (MapLabels mirrors this formula).
fn ringCover(d: f32, r: f32, px: f32, double: bool) -> f32 {
  let pad = max(7.0 * px, min(r * 0.2, 18.0 * px));
  let ring = 1.0 - smoothstep(0.6 * px, 1.5 * px, abs(d - (r + pad)));
  if (!double) {
    return ring * 0.5;
  }
  let ring2 = 1.0 - smoothstep(0.5 * px, 1.3 * px, abs(d - (r + pad * 1.7)));
  return ring * 0.82 + ring2 * 0.18;
}

// The Sun's disc: strong limb darkening (hot gold centre, deep orange edge) and granulation sized
// for a disc hundreds of pixels wide.
fn sunCol(q: vec2f, t: f32) -> vec3f {
  let z = sqrt(max(1.0 - dot(q, q), 0.0));
  let limb = pow(z, 0.5);
  let g = fbm3(vec3f(q * 22.0, t * 0.05), 3) + 0.5 * fbm3(vec3f(q * 5.0, t * 0.02 + 7.0), 2);
  // Linear light under AgX: saturated values keep it a star, not a beige plate.
  let warm = mix(vec3f(1.0, 0.3, 0.04), vec3f(1.0, 0.66, 0.26), limb);
  return warm * (0.5 + 1.25 * limb) * (1.0 + 0.11 * g);
}

// Sun direction (view space: x right, y up, z toward the viewer) for a body on an ellipse around
// the Sun, plus the light's strength there (a gentle falloff with orbit size reads as distance).
// The view looks down on the ecliptic: sin(elevation) = ry / rx. A body on the far half of its
// orbit (above the centre on screen) shows its day side; one on the near half is backlit.
fn sunLight(C: vec2f, c: vec2f, rx: f32, ry: f32, rxEarth: f32) -> vec4f {
  let cp = (C.x - c.x) / rx;
  let sp = (C.y - c.y) / ry;
  let se = clamp(ry / rx, 0.0, 1.0);
  let ce = sqrt(1.0 - se * se);
  let L = normalize(vec3f(-cp, -sp * se, sp * ce));
  let I = clamp(pow(rx / max(rxEarth, 1e-3), -0.28), 0.62, 1.12);
  return vec4f(L, I);
}

// Lambert with a little wrap (soft terminators on gas giants, crisp on rock).
fn lit(n: vec3f, L: vec3f, wrap: f32) -> f32 {
  return max(dot(n, L) + wrap, 0.0) / (1.0 + wrap);
}

// Atmosphere glow on the limb, only where the Sun reaches it.
fn rimLit(n: vec3f, L: vec3f, power: f32) -> f32 {
  return pow(1.0 - max(n.z, 0.0), power) * smoothstep(-0.25, 0.45, dot(n, L));
}

fn satFrame(v: vec2f) -> vec2f {
  let ct = cos(SAT_TILT);
  let st = sin(SAT_TILT);
  return vec2f(v.x * ct + v.y * st, -v.x * st + v.y * ct);
}

fn ringAlpha(rho: f32) -> f32 {
  if (rho < RING_IN || rho > RING_OUT) {
    return 0.0;
  }
  return textureSampleLevel(ringTex, samp, vec2f((rho - RING_IN) / (RING_OUT - RING_IN), 0.5), 1.0).a;
}

// Saturn's ring, tilted; the back half (behind the disc) or the front half (over it), with the
// planet's shadow on it. Only called inside its bounding circle (a few thousand pixels).
fn saturnRing(col: vec3f, p: vec2f, C: vec2f, r: f32, px: f32, back: bool, L: vec3f, I: f32) -> vec3f {
  let a = satFrame((p - C) / r);
  if ((a.y > 0.0) != back) {
    return col;
  }
  let open = ringOpen();
  let rl = length(vec2f(a.x, a.y / open.x));
  let e = px / r;
  let cov = clamp((rl - RING_IN) / e * 0.3 + 0.5, 0.0, 1.0) * clamp((RING_OUT - rl) / e * 0.3 + 0.5, 0.0, 1.0);
  if (cov <= 0.0) {
    return col;
  }
  let u = clamp((rl - RING_IN) / (RING_OUT - RING_IN), 0.0, 1.0);
  let ra = ringAlpha(clamp(rl, RING_IN, RING_OUT)) * cov;
  // The ring point in 3D (Saturn radii): the ring plane holds (1, 0, 0) and (0, sin o, -cos o).
  let P = vec3f(a.x, a.y, -a.y * open.y / max(open.x, 1e-3));
  let La = vec3f(satFrame(L.xy), L.z);
  let b = dot(P, La);
  let h = b * b - (dot(P, P) - 1.0);
  let shadow = select(0.0, smoothstep(0.0, 0.06, h), b < 0.0);
  let light = I * (0.55 + 0.6 * abs(dot(vec3f(0.0, open.y, open.x), La))) * (1.0 - 0.9 * shadow);
  let base = select(vec3f(0.92, 0.86, 0.73) * (0.9 + 0.35 * u), vec3f(0.86, 0.80, 0.68) * (0.85 + 0.35 * u), back);
  return mix(col, base * light, ra * select(0.92, 0.9, back));
}

// How much of Saturn's disc at normal n the ring shades from the Sun.
fn ringShadowOnSaturn(n: vec3f, L: vec3f) -> f32 {
  let na = vec3f(satFrame(n.xy), n.z);
  let La = vec3f(satFrame(L.xy), L.z);
  let open = ringOpen();
  let nr = vec3f(0.0, open.y, open.x);
  let dl = dot(La, nr);
  if (abs(dl) < 1e-3) {
    return 0.0;
  }
  let s = -dot(na, nr) / dl;
  if (s <= 0.0) {
    return 0.0;
  }
  return ringAlpha(length(na + s * La)) * 0.8;
}

// Planets and Luna, lit from the Sun's 3D direction L with strength I. n: unit normal, view space.
fn bodyCol(i: i32, t: f32, n: vec3f, L: vec3f, I: f32) -> vec3f {
  let ndl = dot(n, L);
  let e = viewElevation();
  if (i == 1) {
    // Earth: day map, drifting clouds, sun glint on the oceans, blue air on the lit limb,
    // a warm band along the terminator.
    let spin = 1.1 + t * 0.010;
    let uv = sphereUV(n, spin, poleRoll(e, 0.3));
    let land = tex(dayTex, uv);
    let clouds = textureSampleLevel(cloudsTex, samp, uv + vec2f(t * 0.0014, 0.0), 1.0).r;
    let ocean = textureSampleLevel(oceanTex, samp, uv, 1.0).r;
    let alb = mix(land, vec3f(0.94, 0.96, 0.99), clamp(clouds, 0.0, 1.0) * 0.85);
    let H = normalize(L + vec3f(0.0, 0.0, 1.0));
    let spec = pow(max(dot(n, H), 0.0), 48.0) * (1.0 - ocean) * (1.0 - clouds) * 0.5;
    let dusk = exp(-pow(ndl / 0.12, 2.0)) * 0.08;
    return I * (alb * (AMBIENT + 1.6 * lit(n, L, 0.04))
      + vec3f(0.30, 0.55, 1.0) * rimLit(n, L, 2.6) * 0.55
      + vec3f(1.0, 0.45, 0.18) * dusk
      + vec3f(1.0, 0.96, 0.88) * spec * step(0.0, ndl));
  }
  if (i == 2) {
    // Luna: airless grey, a hard terminator.
    let uv = sphereUV(n, 0.4, poleRoll(e, 0.1));
    let alb = tex(lunaTex, uv) * 1.15;
    return I * alb * (AMBIENT + 1.6 * smoothstep(-0.02, 0.12, ndl) * max(ndl, 0.0));
  }
  if (i == 3) {
    let uv = sphereUV(n, 0.7, poleRoll(e, 0.3));
    let alb = tex(marsTex, uv) * vec3(1.08, 0.84, 0.68);
    return I * (alb * (AMBIENT + 1.75 * lit(n, L, 0.03))
      + vec3(0.95, 0.62, 0.42) * rimLit(n, L, 3.0) * 0.18);
  }
  // Gas giants: soft terminator and a little limb darkening.
  let limbDark = mix(0.72, 1.0, sqrt(max(n.z, 0.0)));
  if (i == 4) {
    let uv = sphereUV(n, 0.5 + t * 0.008, poleRoll(e, 0.05));
    let alb = tex(jupiterTex, uv) * vec3(1.02, 0.93, 0.82);
    return I * (alb * limbDark * (AMBIENT + 1.7 * lit(n, L, 0.12))
      + vec3(1.0, 0.85, 0.65) * rimLit(n, L, 2.6) * 0.12);
  }
  if (i == 5) {
    // Saturn's equator is its ring plane: same screen tilt, pole along the ring normal.
    let uv = sphereUV(vec3f(satFrame(n.xy), n.z), 0.25, -asin(ringOpen().x));
    let alb = tex(saturnTex, uv) * vec3(1.02, 0.94, 0.8);
    let ringShade = 1.0 - ringShadowOnSaturn(n, L);
    return I * (alb * limbDark * (AMBIENT + 1.65 * lit(n, L, 0.12) * ringShade)
      + vec3(1.0, 0.88, 0.68) * rimLit(n, L, 2.8) * 0.1);
  }
  let uv = sphereUV(n, 0.8 + t * 0.004, poleRoll(e, 0.35));
  let alb = tex(neptuneTex, uv) * vec3(0.72, 0.86, 1.08);
  return I * (alb * limbDark * (AMBIENT + 1.8 * lit(n, L, 0.1))
    + vec3(0.42, 0.62, 1.0) * rimLit(n, L, 2.6) * 0.3);
}

// Salto (roadmap): deep-space probe marker, small bright diamond with a faint inbound trail.
fn probeCol(q: vec2f, t: f32) -> vec3f {
  let diamond = abs(q.x) + abs(q.y);
  let core = 1.0 - smoothstep(0.42, 0.72, diamond);
  let ring = 1.0 - smoothstep(0.06, 0.2, abs(diamond - 0.95));
  let tw = 0.75 + 0.25 * sin(t * 2.1);
  let c = vec3(0.88, 0.93, 1.0) * (core * (1.5 + 0.6 * tw)) + vec3(0.72, 0.82, 1.0) * ring * 0.55;
  let ty = q.y * 7.0;
  let trail = exp(-ty * ty) * smoothstep(0.6, 1.0, q.x) * (1.0 - smoothstep(1.0, 3.2, q.x));
  return c + vec3(0.62, 0.74, 1.0) * trail * 0.4 * tw;
}

// Pulsar: bluish-white core, beams and an expanding pulse ring.
fn pulsarCol(q: vec2f, t: f32) -> vec3f {
  let d = length(q);
  let core = exp(-d * d * 3.2) * 1.9 + (1.0 - smoothstep(0.28, 0.42, d)) * 1.4;
  let pulse = fract(t / 1.25);
  let dr = (d - (1.05 + pulse * 2.2)) / 0.13;
  let ring = exp(-dr * dr) * pow(1.0 - pulse, 1.4);
  let bx = q.x / 0.16;
  let by = q.y / 0.14;
  let beam = exp(-bx * bx) * exp(-abs(q.y) / 1.5);
  let beam2 = exp(-by * by) * exp(-abs(q.x) / 1.2);
  return vec3(0.78, 0.86, 1.0) * (core + ring * 0.9 + beam * 0.55 + beam2 * 0.35);
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let t = params.time;
  let px = abs(dpdy(uv.y)) * 2.0; // iso units per pixel (uniform)
  let p = vec2f((uv.x * 2.0 - 1.0) * params.aspect, 1.0 - uv.y * 2.0);
  let sel = i32(round(params.selected));
  let hov = i32(round(params.highlight));

  // Background: sky map if bound (same as the planet scenes) + procedural stars. When the tall map
  // is dragged the sky follows at a third of the speed: parallax, the stars are far behind.
  // The sky is seen through the same lens as the body scenes (34-40 degree vertical field there):
  // tan(half fov) = params.pad0 per iso unit (scene/src/renderer.ts, wider on portrait so the stars
  // keep their size across the narrow screen). px * that is the true angular size of a pixel, so
  // the sky map samples its sharp mip and the stars stay pin-points, not blown-up texels.
  let sky = p - vec2f(0.0, bodies[1].w * 0.33);
  let skyTan = params.pad0;
  let rd = normalize(vec3f(sky * skyTan, -1.0));
  var col = spaceColor + starfield(rd, 1.0, px * skyTan, skyTex, skySamp) * 1.15;
  // Subtle milky glow in the lower left, keeps the map from reading as flat black.
  col = col + vec3f(0.030, 0.035, 0.055) * exp(-length(sky - vec2f(-params.aspect * 0.45, -0.72)) * 1.7);

  let sun = bodies[0].xy;
  let rSun = bodies[0].z;
  let ds = length(p - sun);
  let dl = max(ds - rSun, 0.0);

  // Sun glow, measured from the limb so the giant disc does not flood the screen.
  let glow = 0.08 / (1.0 + pow(dl / 0.08, 1.5)) + 0.025 * exp(-dl / 0.9) + 0.3 * exp(-dl / 0.025);
  col = col + vec3f(1.0, 0.62, 0.3) * glow;
  let angS = atan2(p.y - sun.y, p.x - sun.x);
  let rays = 0.5 + 0.5 * sin(angS * 23.0 + 1.7) * sin(angS * 9.0 - 0.6);
  col = col + vec3f(1.0, 0.6, 0.3) * rays * 0.04 * exp(-dl / 0.22);
  // Chromosphere: a thin red-orange rim just outside the limb.
  col = col + vec3f(1.0, 0.32, 0.1) * 0.35 * exp(-dl / 0.006) * step(rSun, ds);

  // The Sun's disc.
  if (ds < rSun + px) {
    let cov = clamp((rSun - ds) / px + 0.5, 0.0, 1.0);
    col = mix(col, sunCol((p - sun) / rSun, t), cov);
  }

  // Orbit arcs around the Sun. The far half (above the Sun on screen) passes behind its disc, the
  // near half in front of it. The trail is only evaluated near a line.
  let insideSun = ds < rSun;
  for (var i = 1; i < N; i = i + 1) {
    let B = bodies[i * 2];
    let M = bodies[i * 2 + 1];
    if (M.x > 0.5 && M.x < 1.5 && !(insideSun && p.y > sun.y)) {
      let oc = orbitCover(p, sun, M.y, M.z, px * 1.15);
      if (oc > 0.002) {
        var a = orbitTrail(p, sun, B.xy, M.y, M.z);
        if (i == sel || i == hov) {
          a = a + 0.05;
        }
        col = mix(col, vec3f(0.78, 0.82, 0.9), oc * a);
      }
    }
  }

  if (sel == 0 || hov == 0) {
    col = mix(col, vec3f(1.0, 0.98, 0.94), ringCover(ds, rSun, px, sel == 0));
  }

  // Earth's orbit decides the light for Earth and Luna; its size is the falloff reference.
  let rxEarth = bodies[3].y;

  // Bodies, back to front. Saturn's back ring is drawn with its disc; its front ring after.
  for (var i = 1; i < N; i = i + 1) {
    let B = bodies[i * 2];
    let M = bodies[i * 2 + 1];
    let C = B.xy;
    let r = B.z;
    let d = length(p - C);

    if (i >= 7) {
      // Pulsar and probe are light, not discs: added, faded out before the edge of their reach.
      let reach = r * 3.4;
      if (d < reach) {
        let q = (p - C) / r;
        let pc = select(pulsarCol(q, t), probeCol(q, t), i == 7);
        col = col + pc * (1.0 - smoothstep(r * 2.4, reach, d));
      }
    } else {
      // Luna takes Earth's sunlight (same direction at this scale).
      let lb = select(i, 1, i == 2);
      let Lb = bodies[lb * 2];
      let Lm = bodies[lb * 2 + 1];
      let SL = sunLight(Lb.xy, sun, Lm.y, Lm.z, rxEarth);

      if (i == 5 && d < r * 2.4) {
        col = saturnRing(col, p, C, r, px, true, SL.xyz, SL.w);
      }
      if (d < r + px) {
        let q = (p - C) / r;
        let z = sqrt(max(1.0 - dot(q, q), 0.0));
        let cov = clamp((r - d) / px + 0.5, 0.0, 1.0) * select(1.0, params.moon, i == 2);
        col = mix(col, bodyCol(i, t, vec3f(q.x, q.y, z), SL.xyz, SL.w), cov);
      }
      if (i == 5 && d < r * 2.4) {
        col = saturnRing(col, p, C, r, px, false, SL.xyz, SL.w);
      }
      // Luna's orbit after Earth's disc: its near half crosses in front of Earth.
      if (i == 1) {
        let LM = bodies[5];
        let oc = orbitCover(p, C, LM.y, LM.z, px * 1.1);
        if (oc > 0.002 && !(d < r && p.y > C.y)) {
          let a = select(0.09, 0.16, sel == 2 || hov == 2) * params.moon;
          col = mix(col, vec3f(0.78, 0.82, 0.9), oc * a);
        }
      }
    }

    // Selected (current stop) and hover rings.
    if ((i == sel || i == hov) && (i != 2 || params.moon > 0.5)) {
      col = mix(col, vec3f(1.0, 0.98, 0.94), ringCover(d, r, px, i == sel));
    }
  }

  return vec4f(col, 0.0);
}
