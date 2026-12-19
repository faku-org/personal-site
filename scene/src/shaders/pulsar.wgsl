// Neutron star: point-mass lensing of the starfield (theta_s = theta -
// thetaE^2 / theta, surface brightness conserved), a surface that shows more
// than a hemisphere (Beloborodov), ~1e6 K blue-white emission with hotter
// polar caps, and two volumetric beam cones along the inclined magnetic axis:
// bright narrow core, soft scattering halo, fading with distance.

import { perlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { voronoi3d } from "@vgpu/wgsl-std/noise";
import { hash1 } from "@vgpu/wgsl-std/hash";
import { starfield, rotAxis, spaceColor, bodyFrame, blackbodyWB } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  tanHalf: f32,
  dist: f32,
  phase: f32,
  incl: f32,
  compactness: f32,
  thetaE: f32,
  beamCore: f32,
  beamHalo: f32,
  beamLen: f32,
  radiance: f32,
  omega: vec4f,
  temp: f32,     // surface temperature (K)
  diskI: f32, // accretion disk intensity 0..1.5
  diskOn: f32, // 1 = disk visible
  pad2: f32,
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  lens: vec4f, // xy = principal-point offset (NDC)
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var skySamp: sampler;

const STEPS: i32 = 40;

// Convection height field on the body-fixed sphere: large bubbly cells
// (domed, separated by dark lanes, ~35 across the disc) with smaller granules
// inside. Slow boiling: the warp field and the cell lattice drift over time.
fn cellHeight(p: vec3f, t: f32, fine: bool) -> f32 {
  // Strongly time-varying warp: cells drift, merge and split continuously.
  let wq = p * 2.2 + vec3f(0.0, 0.0, t * 0.10);
  let warp = vec3f(perlin3d(wq), perlin3d(wq + vec3f(5.1, 2.3, 0.0)), perlin3d(wq + vec3f(1.7, 8.4, 0.0)));
  let drift = vec3f(t * 0.085, sin(t * 0.21) * 0.7, cos(t * 0.17) * 0.7);
  let v = voronoi3d(p * 10.5 + warp * 1.35 + drift);
  // Bubbles: bright domed interiors, wide soft dark borders (f1/f2 -> 1 at the border).
  let ratio = v.f1 / max(v.f2, 1e-4);
  let bubble = 1.0 - smoothstep(0.35, 1.0, ratio);
  let dome = 1.0 - smoothstep(0.0, 0.85, v.f1);
  let edge = smoothstep(0.0, 0.30, v.f2 - v.f1);
  // Granules inside each cell: soft noise, no second lattice.
  let gran = perlin3d(p * 34.0 + warp * 2.0 - vec3f(0.0, t * 0.11, 0.0)) + 0.5 * perlin3d(p * 70.0 + vec3f(t * 0.09));
  var hgt = bubble * (0.45 + 0.55 * dome) * (0.30 + 0.70 * edge) * (0.85 + 0.35 * gran);
  if (fine) {
    // Second, finer Voronoi scale boiling at its own rate.
    let v2 = voronoi3d(p * 26.0 + warp * 1.1 - drift * 1.7 + vec3f(0.0, t * 0.05, 0.0));
    let r2 = v2.f1 / max(v2.f2, 1e-4);
    let bub2 = 1.0 - smoothstep(0.4, 1.0, r2);
    hgt = hgt * (0.75 + 0.45 * bub2);
  }
  return hgt;
}

fn beams(ro: vec3f, rd: vec3f, rho: f32, tEnd: f32, mw: vec3f, jitter: f32) -> vec3f {
  let L = params.beamLen;
  if (rho >= L) {
    return vec3f(0.0);
  }
  let tc = -dot(ro, rd);
  let hc = sqrt(L * L - rho * rho);
  let t0 = tc - hc;
  let t1 = min(tc + hc, tEnd);
  if (t1 <= t0) {
    return vec3f(0.0);
  }
  let dt = (t1 - t0) / f32(STEPS);
  let core = params.beamCore;
  let halo = params.beamHalo;
  var acc = vec3f(0.0);
  for (var i = 0; i < STEPS; i = i + 1) {
    let t = t0 + (f32(i) + jitter) * dt;
    let p = ro + rd * t;
    let r = length(p);
    if (r < 1.05) {
      continue;
    }
    let u = p / r;
    // Angle from the (bipolar) magnetic axis.
    let ang = acos(min(abs(dot(u, mw)), 1.0));
    // Cone widens slightly with distance (opening of the emission region).
    let spread = 1.0 + 0.04 * r;
    let a = ang / spread;
    let prof = exp(-pow(a / core, 2.0)) + 0.16 * exp(-pow(a / halo, 2.0));
    // Emissivity falls with distance and fades out toward the beam length.
    let fall = pow(1.0 / r, 1.25) * (1.0 - smoothstep(L * 0.35, L, r));
    let warm = smoothstep(1.0, 9.0, r);
    let tint = mix(vec3f(0.85, 0.93, 1.0), vec3f(0.35, 0.60, 1.0), warm);
    acc = acc + tint * (prof * fall * dt);
  }
  return acc;
}

// Inclined accretion disk in the spin-equatorial plane: Keplerian
// differential rotation (inner edge laps the outer), filamentary streaks
// along the orbit, hot inner rim, segmented arcs. Additive; the far side is
// occluded by the star analytically.
fn accretionDisk(
  ro: vec3f, rd: vec3f, rho: f32, b: f32, omega: vec3f, t: f32, pixAng: f32,
) -> vec3f {
  if (params.diskOn < 0.5 || params.diskI <= 0.001) {
    return vec3f(0.0);
  }
  let denom = dot(rd, omega);
  if (abs(denom) < 1e-4) {
    return vec3f(0.0);
  }
  let tt = -dot(ro, omega) / denom;
  if (tt <= 0.0) {
    return vec3f(0.0);
  }
  // Occlusion by the star (geometric radius 1): analytic 1 px coverage of the
  // limb so the shadow edge on the disk is antialiased instead of a hard arc.
  let tStar = -b - sqrt(max(1.0 - rho * rho, 0.0));
  let dist2 = dot(ro, ro);
  let limbGrad = max(pixAng * sqrt(max(dist2 - rho * rho, 1e-4)), 1e-6);
  let starCov = clamp((1.0 - rho) / limbGrad + 0.5, 0.0, 1.0);
  let diskVis = 1.0 - select(0.0, starCov, tt > tStar);
  let pos = ro + rd * tt;
  let r = length(pos);
  if (r < 1.32 || r > 3.3) {
    return vec3f(0.0);
  }
  // Disk-local frame.
  let refv = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(omega.y) > 0.9);
  let e1 = normalize(cross(omega, refv));
  let e2 = cross(omega, e1);
  let lx = dot(pos, e1);
  let ly = dot(pos, e2);
  let ang = atan2(ly, lx);
  // Keplerian shear: angular speed ~ r^-1.5, inner edge visibly faster.
  let kep = ang + t * 0.55 * pow(r, -1.5) * 6.2831;
  // Filamentary streaks sheared along the orbit.
  let streak = perlin3d(vec3f(cos(kep) * r * 5.0, sin(kep) * r * 5.0, r * 7.0 - t * 0.15));
  let streak2 = perlin3d(vec3f(cos(kep) * 14.0, sin(kep) * 14.0, r * 3.0 + 4.0));
  let fil = clamp(0.45 + 1.25 * streak + 0.6 * streak2, 0.0, 1.0);
  // Segmented arcs: brightness varies around the ring, not uniform.
  let arcs = 0.45 + 0.55 * (0.5 + 0.5 * sin(ang * 3.0 + 1.7 * sin(kep * 0.5)));
  // Radial profile: hot rim at the inner edge, long faint tail.
  let prof = smoothstep(1.32, 1.48, r) * (1.0 - smoothstep(2.1, 3.3, r)) * (0.30 + 0.85 * exp(-(r - 1.32) * 2.4));
  // Viewing-angle variation: tangent-brightened approaching/receding sides.
  let tang = normalize(cross(omega, pos));
  let dop = 0.75 + 0.5 * pow(abs(dot(rd, tang)), 2.0);
  let hotIn = blackbodyWB(params.temp * 0.9, 12000.0);
  let coolOut = vec3f(0.45, 0.62, 1.0);
  let tint = mix(hotIn, coolOut, smoothstep(1.35, 2.8, r));
  return tint * (prof * fil * arcs * dop * diskVis) * params.diskI * params.radiance * 0.09;
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let fwd = normalize(params.camFwd.xyz);
  let right = normalize(params.camRight.xyz);
  let up = normalize(params.camUp.xyz);
  let ndc = vec2f(((uv.x * 2.0 - 1.0) - params.lens.x) * params.aspect, (1.0 - uv.y * 2.0) - params.lens.y);
  let rd = normalize(fwd + (right * ndc.x + up * ndc.y) * params.tanHalf);
  let ro = params.camPos.xyz;
  let omega = normalize(params.omega.xyz);
  let frame = bodyFrame(omega, params.incl);
  let mw = rotAxis(frame.m, omega, params.phase);

  let b = dot(ro, rd);
  let rho = sqrt(max(dot(ro, ro) - b * b, 0.0));
  // Angular footprint of one pixel (uniform control flow).
  let pixAng = abs(dpdy(uv.y)) * 2.0 * params.tanHalf;
  let dist = length(ro);
  let limbGrad = max(pixAng * sqrt(max(dist * dist - rho * rho, 1e-4)), 1e-6);
  let px = limbGrad;

  // Apparent radius of a star of radius 1 with rs/R = compactness.
  let k = 1.0 - params.compactness;
  let robs = 1.0 / sqrt(k);

  // Background: lensed starfield. Surface brightness is conserved; stars are
  // only stretched (sigma follows the tangential magnification).
  let theta = acos(clamp(dot(rd, fwd), -1.0, 1.0));
  let te2 = params.thetaE * params.thetaE;
  let thS = theta - te2 / max(theta, 1e-4);
  let stretch = clamp(theta / max(abs(thS), 1e-4), 1.0, 4.0);
  let localXY = vec2f(dot(rd, right), dot(rd, up));
  let az = normalize(localXY + vec2f(1e-6, 0.0));
  let src = right * (sin(thS) * az.x) + up * (sin(thS) * az.y) + fwd * cos(thS);
  var col = spaceColor + starfield(src, stretch, pixAng, skyTex, skySamp) * 0.8;

  // Star surface.
  let cov = clamp((robs - rho) / px + 0.5, 0.0, 1.0);
  if (cov > 0.0) {
    let q = clamp(rho / robs, 0.0, 1.0);
    let ca = sqrt(1.0 - q * q);                       // cos(alpha), alpha = asin(q)
    // Beloborodov: 1-cos(alpha) = (1-cos(psi))*(1-rs/R), inverted for the
    // per-ray surface lookup. More than a hemisphere is visible (~136 deg of
    // colatitude at rs/R = 0.42; ~115 deg for R = 3 rs).
    let cosPsi = 1.0 - (1.0 - ca) / k;
    let psi = acos(clamp(cosPsi, -1.0, 1.0));
    let n = vec3f(sin(psi) * az.x, sin(psi) * az.y, cos(psi));
    let nb = rotAxis(n, omega, -params.phase);
    let cm = abs(dot(nb, frame.m));
    let cap = exp(-(1.0 - cm) * 18.0);

    // Height field + normal by finite differences on the sphere.
    let tt = params.time;
    let t1 = normalize(cross(nb, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(nb.y) > 0.9)));
    let t2 = cross(nb, t1);
    let e = 0.006;
    let h0 = cellHeight(nb, tt, true);
    let h1 = cellHeight(normalize(nb + t1 * e), tt, false);
    let h2 = cellHeight(normalize(nb + t2 * e), tt, false);
    let grad = ((h1 - h0) * t1 + (h2 - h0) * t2) / e;
    let nbp = normalize(nb - grad * 0.085);
    let nc = rotAxis(nbp, omega, params.phase); // back to the camera frame
    // Relief read through a soft key from the upper left plus a view term.
    let key = normalize(vec3f(-0.45, 0.55, 0.70));
    let shade = 0.52 + 0.72 * max(dot(nc, key), 0.0) + 0.30 * (dot(nc, n) - 1.0) * 6.0;

    let tint = blackbodyWB(params.temp, 12000.0);
    // Interior a little more saturated than the blackbody chromaticity.
    let sat = clamp(mix(vec3f(dot(tint, vec3f(0.2126, 0.7152, 0.0722))), tint, 1.6), vec3f(0.0), vec3f(1.0));
    let emis = sat * (0.10 + 1.8 * h0) * max(shade, 0.12);
    let hot = blackbodyWB(params.temp * 2.0, 6500.0);
    // Thin, crisp, near-white rim hugging the limb (limb brightening).
    let q2 = rho / robs;
    let rim = smoothstep(0.90, 0.985, q2) * (1.0 - smoothstep(0.993, 1.0, q2));
    var star = (emis + hot * 0.5 * cap) * params.radiance;
    star = mix(star, vec3f(1.0, 0.98, 1.0) * params.radiance * 3.2, rim * 0.85);
    star = star * sqrt(k);
    col = mix(col, star, cov);
  }

  // Beams, integrated along the (unbent) ray; clipped where the ray enters the star.
  var tEnd = 1e9;
  if (rho < robs) {
    tEnd = -b - sqrt(max(1.0 - rho * rho, 0.0));
  }
  let jit = hash1(dot(frag.xy, vec2f(0.1031, 0.11369)));
  col = col + beams(ro, rd, rho, tEnd, mw, jit) * params.radiance * 0.11;
  col = col + accretionDisk(ro, rd, rho, b, omega, params.time, pixAng);

  // Faint haze around the star (hot magnetosphere).
  let haze = exp(-max(rho - robs, 0.0) * 1.2) * 0.35;
  return vec4f(col, haze);
}
