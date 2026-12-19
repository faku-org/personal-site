// System map: the Sun on the right and the route's stops in order toward the left,
// each on its own visible orbit arc. Pure screen-space composition driven by the
// layout buffer (scene/src/map.ts): positions and radii are isotropic NDC units
// (x in [-aspect, aspect], y in [-1, 1]) so the same layout serves hit-testing and labels.

import { starfield, spaceColor } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  selected: f32, // index in MAP_BODIES (0 = Sun)
  pad: f32,
}
@group(0) @binding(0) var<uniform> params: Params;
// Two vec4f per body: (x, y, r, index), (orbit, orbitK, 0, 0).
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

// Approximate iso-space distance to an axis-aligned ellipse ring.
fn orbitCover(p: vec2f, c: vec2f, rx: f32, ry: f32, width: f32) -> f32 {
  let q = (p - c) / vec2f(rx, ry);
  let d = length(q);
  let dn = max(d, 1e-4);
  // |grad d| = |q / (dn * r)|
  let g = length((q / dn) / vec2f(rx, ry));
  let dist = abs(d - 1.0) / max(g, 1e-7);
  return 1.0 - smoothstep(width * 0.55, width * 1.45, dist);
}

fn bodyCol(i: i32, p: vec2f, C: vec2f, r: f32, t: f32, n: vec3f, L: vec3f) -> vec3f {
  if (i == 1) {
    // Earth: day map + drifting clouds + blue limb.
    let spin = 1.1 + t * 0.010;
    let uv = sphereUV(n, spin, 0.32);
    let land = tex(dayTex, uv);
    let clouds = textureSampleLevel(cloudsTex, samp, uv + vec2f(t * 0.0014, 0.0), 1.0).r;
    let ocean = textureSampleLevel(oceanTex, samp, uv, 1.0).r;
    let alb = mix(land, vec3f(0.94, 0.96, 0.99), clamp(clouds, 0.0, 1.0) * 0.85);
    let ndl = max(dot(n, L), 0.0);
    let rim = pow(1.0 - max(n.z, 0.0), 2.4);
    let spec = pow(max(dot(reflect(-L, n), vec3f(0.0, 0.0, 1.0)), 0.0), 36.0) * (1.0 - ocean) * 0.35;
    return alb * (0.10 + 1.55 * ndl) * vec3f(0.98, 0.99, 1.0)
      + vec3f(0.30, 0.55, 1.0) * rim * (0.42 + 0.6 * ndl)
      + vec3f(1.0, 0.96, 0.88) * spec;
  }
  if (i == 2) {
    // Luna: airless grey.
    let uv = sphereUV(n, 0.4, 0.2);
    let alb = tex(lunaTex, uv) * 1.15;
    let ndl = smoothstep(-0.05, 0.2, dot(n, L)) * max(dot(n, L), 0.0);
    return alb * (0.04 + 1.5 * ndl);
  }
  if (i == 3) {
    let uv = sphereUV(n, 0.7, 0.35);
    let alb = tex(marsTex, uv) * vec3(1.08, 0.84, 0.68);
    let ndl = max(dot(n, L), 0.0);
    let rim = pow(1.0 - max(n.z, 0.0), 3.0);
    return alb * (0.10 + 1.7 * ndl) + vec3(0.95, 0.62, 0.42) * rim * 0.22 * (0.3 + ndl);
  }
  if (i == 4) {
    let uv = sphereUV(n, 0.5 + t * 0.008, 0.06);
    let alb = tex(jupiterTex, uv) * vec3(1.02, 0.93, 0.82);
    let ndl = max(dot(n, L), 0.0);
    let rim = pow(1.0 - max(n.z, 0.0), 2.6);
    return alb * (0.12 + 1.55 * pow(ndl, 0.85)) + vec3(1.0, 0.85, 0.65) * rim * 0.16 * (0.2 + ndl);
  }
  if (i == 5) {
    let uv = sphereUV(n, 0.25, -0.2);
    let alb = tex(saturnTex, uv) * vec3(1.02, 0.94, 0.8);
    let ndl = max(dot(n, L), 0.0);
    let rim = pow(1.0 - max(n.z, 0.0), 2.8);
    return alb * (0.12 + 1.5 * pow(ndl, 0.9)) + vec3(1.0, 0.88, 0.68) * rim * 0.14 * (0.2 + ndl);
  }
  if (i == 6) {
    let uv = sphereUV(n, 0.8 + t * 0.004, 0.3);
    let alb = tex(neptuneTex, uv) * vec3(0.72, 0.86, 1.08);
    let ndl = max(dot(n, L), 0.0);
    let rim = pow(1.0 - max(n.z, 0.0), 2.6);
    return alb * (0.10 + 1.65 * pow(ndl, 0.85)) + vec3(0.42, 0.62, 1.0) * rim * 0.3 * (0.25 + ndl);
  }
  if (i == 7) {
    // Salto (roadmap): deep-space probe marker, small bright diamond with a faint trail.
    let q = (p - C) / r;
    let d = length(q);
    let ang = atan2(q.y, q.x);
    let diamond = abs(q.x) + abs(q.y);
    let core = 1.0 - smoothstep(0.42, 0.72, diamond);
    let ring = 1.0 - smoothstep(0.06, 0.2, abs(diamond - 0.95));
    let tw = 0.75 + 0.25 * sin(t * 2.1);
    let c = vec3(0.88, 0.93, 1.0) * (core * (1.5 + 0.6 * tw)) + vec3(0.72, 0.82, 1.0) * ring * 0.55;
    // short dot trail toward the right (inbound)
    let ty = q.y * 7.0;
    let trail = exp(-ty * ty) * smoothstep(0.6, 1.0, q.x) * (1.0 - smoothstep(1.0, 3.2, q.x));
    return c + vec3(0.62, 0.74, 1.0) * trail * 0.4 * tw;
  }
  // Pulsar: bluish-white core with rotating pulse rings.
  let d = length(p - C) / r;
  let core = exp(-d * d * 3.2) * 1.9 + (1.0 - smoothstep(0.28, 0.42, d)) * 1.4;
  let pulse = fract(t / 1.25);
  let rr = 1.05 + pulse * 2.2;
  let dr = (d - rr) / 0.13;
  let ring = exp(-dr * dr) * pow(1.0 - pulse, 1.4);
  let bx = (p.x - C.x) / (r * 0.16);
  let by = (p.y - C.y) / (r * 0.14);
  let beam = exp(-bx * bx) * exp(-abs(p.y - C.y) / (r * 1.5));
  let beam2 = exp(-by * by) * exp(-abs(p.x - C.x) / (r * 1.2));
  let c = vec3(0.78, 0.86, 1.0) * (core + ring * 0.9 + beam * 0.55 + beam2 * 0.35);
  return c;
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let t = params.time;
  let px = abs(dpdy(uv.y)) * 2.0; // iso units per pixel (uniform)
  let p = vec2f((uv.x * 2.0 - 1.0) * params.aspect, 1.0 - uv.y * 2.0);

  // Background: sky map if bound (same as the planet scenes) + procedural stars.
  let rd = normalize(vec3f(p * vec2f(0.62, 0.62), -1.6));
  var col = spaceColor + starfield(rd, 1.0, px * 0.85, skyTex, skySamp) * 1.15;
  // Subtle milky glow in the lower left, keeps the map from reading as flat black.
  col = col + vec3f(0.030, 0.035, 0.055) * exp(-length(p - vec2f(-params.aspect * 0.45, -0.72)) * 1.7);

  let sun = bodies[0].xy;
  let rSun = bodies[0].z;

  // Orbit arcs (behind everything).
  for (var i = 1; i < N; i = i + 1) {
    let B = bodies[i * 2];
    let M = bodies[i * 2 + 1];
    let flag = M.x;
    if (flag > 0.5) {
      var c: vec2f;
      var rx: f32;
      var ry: f32;
      let k = select(0.42, M.y, flag < 1.5);
      if (flag < 1.5) {
        c = sun;
        let dx = B.x - sun.x;
        let dy = B.y - sun.y;
        rx = sqrt(dx * dx + (dy / k) * (dy / k));
        ry = k * rx;
      } else {
        // Luna: a small ellipse around Earth.
        let E = bodies[2].xy; // tierra
        c = E;
        let dx = B.x - E.x;
        let dy = B.y - E.y;
        let dist = max(length(vec2f(dx, dy)), 1e-3);
        rx = dist * 0.98;
        ry = dist * 0.55;
      }
      let oc = orbitCover(p, c, rx, ry, px * 1.15);
      let baseA = select(0.20, 0.10, flag > 1.5);
      // Hide orbit lines behind the Sun's glow later; they are faint anyway.
      col = mix(col, vec3f(0.78, 0.82, 0.9), oc * baseA);
    }
  }

  // Sun glow.
  let ds = length(p - sun);
  let glowWide = 0.055 / (1.0 + pow(ds / rSun, 2.2) * 1.4);
  let glowCore = exp(-ds / (rSun * 1.15)) * 0.22;
  col = col + vec3f(1.0, 0.66, 0.34) * (glowWide + glowCore);
  // Corona streamers: very soft angular modulation.
  let angS = atan2(p.y - sun.y, p.x - sun.x);
  let rays = 0.5 + 0.5 * sin(angS * 9.0 + 1.7) * sin(angS * 4.0 - 0.6);
  col = col + vec3f(1.0, 0.6, 0.3) * rays * 0.035 * exp(-ds / (rSun * 2.4));

  // Bodies, back to front. Saturn's back ring is drawn with its disc; its front ring after.
  for (var i = 0; i < N; i = i + 1) {
    let B = bodies[i * 2];
    let C = B.xy;
    let r = B.z;
    let d = length(p - C);
    if (i == 0) {
      if (d < r + px) {
        let q = (p - C) / r;
        let z = sqrt(max(1.0 - dot(q, q), 0.0));
        let disc = vec3f(1.0, 0.80, 0.52) * (1.0 + 1.1 * z) * 1.55;
        let cov = clamp((r - d) / px + 0.5, 0.0, 1.0);
        col = mix(col, disc, cov);
      }
      // Selected ring around the Sun.
      if (params.selected < 0.5) {
        let pad = max(7.0 * px, r * 0.2);
        let dr = abs(d - (r + pad));
        let ring = 1.0 - smoothstep(0.6 * px, 1.5 * px, dr);
        col = mix(col, vec3f(1.0, 0.98, 0.94), ring * 0.8);
      }
      continue;
    }

    // Back ring of Saturn (upper half of the ellipse, behind the disc).
    if (i == 5) {
      let rel = (p - C) / r;
      let ct = cos(-0.24);
      let st = sin(-0.24);
      let a = vec2f(rel.x * ct + rel.y * st, -rel.x * st + rel.y * ct);
      let rl = length(vec2f(a.x, a.y / 0.36));
      let cov = clamp((rl - 1.24) / (px / r) * 0.3 + 0.5, 0.0, 1.0) * clamp((2.32 - rl) / (px / r) * 0.3 + 0.5, 0.0, 1.0);
      let u = clamp((rl - 1.24) / 1.08, 0.0, 1.0);
      let ra = textureSampleLevel(ringTex, samp, vec2f(u, 0.5), 1.0).a * cov;
      if (a.y > 0.0 && ra > 0.001) {
        col = mix(col, vec3f(0.86, 0.80, 0.68) * (0.85 + 0.35 * u), ra * 0.9);
      }
    }

    if (d < r + px) {
      let q = (p - C) / r;
      let z = sqrt(max(1.0 - dot(q, q), 0.0));
      let n = vec3f(q.x, q.y, z);
      let l2 = sun - C;
      let ll = max(length(l2), 1e-4);
      let L = normalize(vec3f(l2.x / ll, l2.y / ll, 0.46));
      let cov = clamp((r - d) / px + 0.5, 0.0, 1.0);
      if (i == 8) {
        // Pulsar has its own glow extending past the core disc.
        let pc = bodyCol(i, p, C, r, t, n, L);
        col = col + pc;
      } else if (i == 7) {
        let pc = bodyCol(i, p, C, r, t, n, L);
        col = col + pc * cov;
      } else {
        let pc = bodyCol(i, p, C, r, t, n, L);
        col = mix(col, pc, cov);
      }
    }

    // Front ring of Saturn (lower half, over the disc).
    if (i == 5) {
      let rel = (p - C) / r;
      let ct = cos(-0.24);
      let st = sin(-0.24);
      let a = vec2f(rel.x * ct + rel.y * st, -rel.x * st + rel.y * ct);
      let rl = length(vec2f(a.x, a.y / 0.36));
      let cov = clamp((rl - 1.24) / (px / r) * 0.3 + 0.5, 0.0, 1.0) * clamp((2.32 - rl) / (px / r) * 0.3 + 0.5, 0.0, 1.0);
      let u = clamp((rl - 1.24) / 1.08, 0.0, 1.0);
      let ra = textureSampleLevel(ringTex, samp, vec2f(u, 0.5), 1.0).a * cov;
      if (a.y <= 0.0 && ra > 0.001) {
        col = mix(col, vec3f(0.92, 0.86, 0.73) * (0.9 + 0.35 * u), ra * 0.92);
      }
    }

    // Selected / current-stop halo ring.
    if (abs(params.selected - f32(i)) < 0.5) {
      let pad = max(7.0 * px, r * 0.2);
      let dr = abs(d - (r + pad));
      let ring = 1.0 - smoothstep(0.6 * px, 1.5 * px, dr);
      let dr2 = abs(d - (r + pad * 1.7));
      let ring2 = 1.0 - smoothstep(0.5 * px, 1.3 * px, dr2);
      col = mix(col, vec3f(1.0, 0.98, 0.94), ring * 0.82 + ring2 * 0.18);
    }
  }

  return vec4f(col, 0.0);
}
