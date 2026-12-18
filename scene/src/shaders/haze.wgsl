// Analytic screen-space lensing (formerly the noise heat haze; scene alpha is
// now ignored by this pass). Per-frame lens uniforms come from renderer.ts:
// up to 6 lenses, each c = (centre uv, radius in uv-y units, kind),
// p = (strength, H in uv-y units, aux, aux). Kinds: 0 none, 1 atmosphere
// refraction, 2 gravitational lensing, 3 warp bubble (reserved, not yet
// implemented). Vacuum bodies (Sun, pulsar magnetosphere, airless moons)
// get no lens at all: there is no air to refract and no "up" in space.
//
// Atmosphere (kind 1): the background seen through the shell just outside the
// limb is displaced toward the planet (the sample point moves outward) by
// strength * exp(-h/H), h = height above the limb at closest approach. A disc
// straddling the limb is therefore compressed against it, as the setting Sun
// is flattened from orbit. Inside the lowest layer only, a small anisotropic
// scintillation (noise stretched along the limb tangent, fast radial
// variation, density^2-weighted) shimmers the background stars.
//
// Gravity (kind 2, pulsar): point-mass weak-field deflection
// alpha_hat ~ 2 r_s / b. At apparent radius r the source is sampled at
// r_s = r - thetaE^2 / r (as in pulsar.wgsl's starfield), clamped near the
// photon sphere and faded in just outside the apparent disc so the stellar
// surface is never smeared; the sample radius is clamped outside the disc.
// Background stars are pushed outward and compressed tangentially, with a
// thin Gaussian Einstein-ring brightening at r = thetaE.
//
// The FTL exit burst is unchanged and lives here so it blooms.

import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";

struct Params {
  time: f32,
  strength: f32, // global multiplier (LOOK.haze x cfg.hazeStrength); 0 = no lensing
  aspect: f32,
  burst: f32,
  c0: vec4f, p0: vec4f, // c = (centre.x, centre.y, radius uv-y, kind); p = (strength, H uv-y, aux, aux)
  c1: vec4f, p1: vec4f,
  c2: vec4f, p2: vec4f,
  c3: vec4f, p3: vec4f,
  c4: vec4f, p4: vec4f,
  c5: vec4f, p5: vec4f,
}
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: Params;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSampleLevel(scene, samp, uv, 0.0);
  var col = base.rgb;
  var ring = vec3f(0.0);
  if (params.strength > 0.0) {
    let cs = array<vec4f, 6>(params.c0, params.c1, params.c2, params.c3, params.c4, params.c5);
    let ps = array<vec4f, 6>(params.p0, params.p1, params.p2, params.p3, params.p4, params.p5);
    let asp = params.aspect;
    let ap = vec2f(uv.x * asp, uv.y); // aspect-corrected coords (radius is in y units)
    var suv = uv;
    for (var i = 0; i < 6; i++) {
      let kind = cs[i].w;
      let rad = cs[i].z;
      if (kind < 0.5 || rad <= 0.0) {
        continue;
      }
      let cenA = vec2f(cs[i].x * asp, cs[i].y);
      let dvec = ap - cenA;
      let r = length(dvec);
      let dir = dvec / max(r, 1e-5);
      if (kind > 0.5 && kind < 1.5) {
        // Atmosphere refraction at the limb (p.x = max offset in uv-y, p.y = H).
        let h = r - rad;
        let H = max(ps[i].y, 1e-5);
        if (h > 0.0 && h < 8.0 * H) {
          let dens = exp(-h / H);
          var offA = dir * (ps[i].x * dens * params.strength);
          // Star scintillation: lowest layer only (dens^2), anisotropic --
          // stretched along the limb tangent (slow along tangent, fast radial).
          let tang = vec2f(-dir.y, dir.x);
          let np = tang * (dot(ap, tang) * 70.0) + dir * (dot(ap, dir) * 220.0);
          let q = vec3f(np, params.time * 2.4);
          let scin = vec2f(perlin3d(q), perlin3d(q + vec3f(7.3, 3.1, 5.9)));
          offA = offA + (tang * scin.x + dir * scin.y) * (0.18 * ps[i].x * dens * dens * params.strength);
          suv = suv + vec2f(offA.x / asp, offA.y);
        }
      } else if (kind > 1.5 && kind < 2.5) {
        // Gravitational lensing. p.x = thetaE / theta_app, p.z = deflection
        // clamp (fraction of radius), p.w = Einstein-ring gain.
        let u = r / rad;
        if (u > 1.0) { // outside the apparent disc only: the surface is never resampled
          let kE = ps[i].x;
          let delta = rad * clamp(kE * kE / max(u, 0.25), 0.0, ps[i].z); // uv-y units
          let wgt = smoothstep(1.0, 1.30, u) * params.strength;
          var sr = r - delta * wgt;
          sr = max(sr, rad * 1.015); // never sample the stellar disc itself
          let sp = cenA + dir * sr;
          suv = vec2f(sp.x / asp, sp.y);
          // Thin Einstein ring at r = thetaE, brightened along the sampled light.
          let rE = rad * kE;
          let sig = rad * 0.045;
          let g = exp(-pow((r - rE) / sig, 2.0));
          ring = ring + vec3f(g * ps[i].w * params.strength);
        }
      }
      // kind 3 (warp bubble): reserved slot, intentionally a no-op for now.
    }
    col = textureSampleLevel(scene, samp, clamp(suv, vec2f(0.0), vec2f(1.0)), 0.0).rgb;
    col = col + col * ring + vec3f(0.75, 0.85, 1.0) * ring * 0.35;
  }
  if (params.burst > 0.0) {
    let r = length((uv - 0.5) * vec2f(params.aspect, 1.0));
    col = col + vec3f(0.80, 0.92, 1.0) * params.burst * (45.0 * exp(-r * r / 0.003) + 0.5 * exp(-r * r / 0.05));
  }
  return vec4f(col, 1.0);
}
