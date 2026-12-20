// Neutron star / magnetar: point-mass lensing of the sky (strong Einstein
// ring and stretched arcs), a surface that shows more than a hemisphere
// (Beloborodov) with multi-scale crust convection, hot magnetic polar caps,
// relativistic limb/Doppler asymmetry, a thin photon ring, twin relativistic
// jets with helical filaments and travelling knots, and an optional warped
// Keplerian accretion disk. `layer > 0.5` renders the body as a transparent
// premultiplied map tile (no sky; output alpha = apparent photosphere coverage).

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
  layer: f32, // 0 = scene (sky + starfield), >0.5 = transparent map tile
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var skySamp: sampler;

const STEPS: i32 = 48;
const DISK_RIN: f32 = 1.45;
const DISK_ROUT: f32 = 4.3;

// Multi-scale crust/convection field on the body-fixed sphere (~0..1.4):
// smooth warped large convection patches, per-cell varied Voronoi plates with
// narrow cooled rifts, medium boiling granules and fine crust grain. Time
// drifts slowly so the surface seethes without a crawling lattice.
fn crustField(p: vec3f, t: f32) -> f32 {
  let wq = p * 1.8 + vec3f(0.0, 0.0, t * 0.06);
  let warp = vec3f(
    perlin3d(wq),
    perlin3d(wq + vec3f(5.1, 2.3, 0.0)),
    perlin3d(wq + vec3f(1.7, 8.4, 0.0)),
  );
  let drift = vec3f(t * 0.03, sin(t * 0.11) * 0.25, cos(t * 0.09) * 0.25);
  let big = perlin3d(p * 3.4 + warp * 0.55 + vec3f(t * 0.025, 0.0, 0.0))
          + 0.55 * perlin3d(p * 6.8 - warp * 0.35 + vec3f(0.0, t * 0.035, 0.0))
          + 0.28 * perlin3d(p * 13.5 + warp * 0.25 + vec3f(t * 0.045, 0.0, 0.0));
  let province = perlin3d(p * 1.9 + warp * 0.35 + vec3f(0.0, 0.0, t * 0.015));
  let v = voronoi3d(p * 5.4 + warp * 0.85 + drift);
  let rift = smoothstep(0.015, 0.11, v.f2 - v.f1);
  let dome = 1.0 - smoothstep(0.0, 1.05, v.f1);
  let ch = hash1(
    f32(v.cell.x) * 1.73 + f32(v.cell.y) * 3.17 + f32(v.cell.z) * 5.31 + 0.5
  );
  let plates = dome * (0.30 + 0.70 * rift) * (0.55 + 0.75 * ch);
  let gran = perlin3d(p * 24.0 + warp * 0.4 + vec3f(t * 0.08, 0.0, 0.0))
            + 0.5 * perlin3d(p * 52.0 - warp * 0.2 + vec3f(0.0, t * 0.07, 0.0));
  // Thin hot crust seams.
  let vein = pow(clamp(1.0 - abs(perlin3d(p * 7.2 + warp * 0.5 + vec3f(0.0, t * 0.04, 0.0))) * 1.6, 0.0, 1.0), 4.0);
  let conv = 0.50 + 0.60 * big + 0.22 * province;
  return conv * (0.44 + 0.68 * plates) + 0.12 * vein + 0.055 * gran;
}

// Relativistic Doppler factor of an emitter moving with velocity v (in c) as
// seen by an observer looking along k (photon travel direction, toward camera).
fn dopplerFactor(v: vec3f, k: vec3f) -> f32 {
  let b2 = min(dot(v, v), 0.94 * 0.94);
  let gamma = 1.0 / sqrt(1.0 - b2);
  return 1.0 / max(gamma * (1.0 - dot(v, k)), 0.25);
}

// Twin relativistic jets along the magnetic axis: narrow spine + limb-bright
// sheath wrapped in helical filaments, travelling internal-shock knots, a soft
// scattering halo, Doppler-beamed approaching side and blue-shifted tip.
fn beams(
  ro: vec3f, rd: vec3f, tEnd: f32, mw: vec3f, t: f32, jitter: f32,
) -> vec3f {
  let L = params.beamLen;
  if (L <= 1.2) {
    return vec3f(0.0);
  }
  // Sphere bound r < L.
  let b = dot(ro, rd);
  let c0 = dot(ro, ro) - L * L;
  let disc = b * b - c0;
  if (disc <= 0.0) {
    return vec3f(0.0);
  }
  let sq = sqrt(disc);
  var t0 = max(-b - sq, 0.0);
  var t1 = min(-b + sq, tEnd);
  if (t1 <= t0) {
    return vec3f(0.0);
  }
  let core = max(params.beamCore, 1e-3);
  let halo = max(params.beamHalo, 1e-3);
  // Clip to a cylinder around the bipolar axis so only rays that actually
  // graze a jet run the integration loop; the soft halo fades to zero before
  // the cylinder radius, so there is no visible clip boundary.
  let cutA = halo * 2.05;
  let spreadL = 1.0 + 0.05 * L;
  let rc = L * min(tan(clamp(cutA * spreadL, 0.02, 0.65)), 0.7);
  let om = dot(ro, mw);
  let oP = ro - mw * om;
  let dm = dot(rd, mw);
  let dP = rd - mw * dm;
  let dP2 = dot(dP, dP);
  if (dP2 > 1e-6) {
    let qa = max(dP2, 1e-6);
    let qb = dot(oP, dP);
    let qc = dot(oP, oP) - rc * rc;
    let qh = qb * qb - qa * qc;
    if (qh <= 0.0) {
      return vec3f(0.0);
    }
    let qs = sqrt(qh);
    t0 = max(t0, (-qb - qs) / qa);
    t1 = min(t1, (-qb + qs) / qa);
    if (t1 <= t0) {
      return vec3f(0.0);
    }
  }
  let dt = (t1 - t0) / f32(STEPS);
  let refv = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), abs(mw.y) > 0.9);
  let e1 = normalize(cross(mw, refv));
  let e2 = cross(mw, e1);
  let k = -rd;
  let beta = 0.42;
  let gamma = 1.0 / sqrt(1.0 - beta * beta);

  var acc = vec3f(0.0);
  for (var i = 0; i < STEPS; i = i + 1) {
    let tt = t0 + (f32(i) + jitter) * dt;
    let p = ro + rd * tt;
    let r = length(p);
    if (r < 1.04 || r > L) {
      continue;
    }
    let u = p / r;
    let s = dot(u, mw);
    let rhoA = r * sqrt(max(1.0 - s * s, 0.0));
    let ang = rhoA / r; // chord ~ angle (jet halo is narrow)
    let spread = 1.0 + 0.05 * r;
    let a = ang / spread;
    let phi = atan2(dot(u, e2), dot(u, e1));
    let side = select(-1.0, 1.0, s >= 0.0);
    // Helical magnetic-field filaments winding outward along each jet.
    let twist = (r - t * 0.95) * 2.3;
    let helix = 0.5 + 0.5 * sin(2.0 * (phi - side * twist) + 5.0 * a / halo);
    let fil = 0.20 + 1.15 * helix * helix;
    let braid = pow(helix, 3.0);
    // Travelling internal-shock knots along the axial coordinate (pulsed
    // emission moving outward from the polar cap).
    let axial = r * abs(s);
    let knot = 0.5 + 0.5 * cos(axial * 1.9 - t * 2.6 + side * 0.8);
    let pulse = 0.70 + 0.65 * knot * knot * knot;
    let spine = exp(-pow(a / (core * 0.85), 2.0));
    let sheath = 1.25 * exp(-pow((a - core * 2.0) / (core * 1.15), 2.0));
    let soft = 0.08 * exp(-pow(a / halo, 2.0));
    // Luminous polar fan at the jet base.
    let fan = 0.45 * exp(-pow(a / (halo * 0.80), 2.0)) * exp(-max(r - 1.05, 0.0) * 1.5);
    let aperture = 1.0 - smoothstep(halo * 1.75, cutA, a);
    let prof = ((spine * (0.72 + 0.28 * fil) + sheath * (0.35 + 0.65 * fil + 0.6 * braid))
              * pulse + soft * (0.75 + 0.25 * fil) + fan) * aperture;
    // Radial falloff, fade at the source and at the far end.
    let fall = pow(1.0 / max(r, 1.0), 1.18)
             * smoothstep(1.0, 1.35, r)
             * (1.0 - smoothstep(L * 0.38, L, r));
    // Bulk relativistic Doppler beaming of each outflow.
    let dir = mw * side;
    let D = 1.0 / max(gamma * (1.0 - beta * dot(dir, k)), 0.35);
    let beam = pow(clamp(D, 0.4, 2.4), 2.2);
    let dopTint = mix(
      vec3f(0.50, 0.68, 1.0), vec3f(0.88, 0.95, 1.0),
      clamp((D - 0.65) * 1.6, 0.0, 1.0),
    );
    let warm = smoothstep(1.0, 9.0, r);
    let tint = mix(vec3f(0.85, 0.93, 1.0), vec3f(0.35, 0.60, 1.0), warm) * dopTint;
    acc = acc + tint * (prof * fall * beam * dt);
  }
  return acc;
}

// Gentle warp/flare of the disk mid-plane (height along its normal).
fn diskHeight(pp: vec3f, e1: vec3f, e2: vec3f, t: f32) -> f32 {
  let r = length(pp);
  let ang = atan2(dot(pp, e2), dot(pp, e1));
  let outer = smoothstep(1.55, 3.4, r);
  return outer * (0.14 * sin(ang * 2.0 + 0.7 + t * 0.12) + 0.16 * (r - 1.55));
}

// Keplerian disk shading at a point in the (warped) disk plane.
fn diskSample(
  pp: vec3f, omega: vec3f, e1: vec3f, e2: vec3f, rd: vec3f, t: f32,
) -> vec3f {
  let r = length(pp);
  if (r < DISK_RIN || r > DISK_ROUT) {
    return vec3f(0.0);
  }
  let ang = atan2(dot(pp, e2), dot(pp, e1));
  // Keplerian differential rotation: angular speed ~ r^-1.5.
  let kep = ang + t * 0.85 * pow(r, -1.5) * 6.2831;
  // Smooth filamentary streaks sheared along the orbit (low azimuthal order
  // so they read as clean lanes instead of pixel noise).
  let n1 = perlin3d(vec3f(cos(kep) * r * 0.85, sin(kep) * r * 0.85, r * 2.4 - t * 0.16));
  let n2 = perlin3d(vec3f(cos(kep) * r * 2.1 + 3.0, sin(kep) * r * 2.1, r * 5.2 + t * 0.04));
  let n3 = perlin3d(vec3f(cos(kep) * r * 4.6 - 2.0, sin(kep) * r * 4.6, r * 9.0 - t * 0.10));
  let fil = clamp(0.50 + 0.95 * n1 + 0.50 * n2, 0.0, 1.0);
  let streak = pow(clamp(0.55 + 1.25 * n2, 0.0, 1.0), 3.0);
  let fine = 0.82 + 0.35 * n3;
  let lanes = (0.24 + 0.72 * fil + 0.62 * streak) * fine;
  // Segmented arcs: broad azimuthal brightness varies around the ring.
  let arcs = 0.50 + 0.50 * sin(ang * 3.0 + 1.4 * sin(ang * 2.0 + r * 1.7));
  // Radial profile: sharp inner edge with a hot rim, long faint outer tail.
  let edgeIn = smoothstep(DISK_RIN, DISK_RIN + 0.05, r);
  let edgeOut = 1.0 - smoothstep(DISK_ROUT * 0.68, DISK_ROUT, r);
  let rim = exp(-(r - DISK_RIN) * 9.0);
  let body = exp(-(r - DISK_RIN) * 1.15);
  let prof = edgeIn * edgeOut * (0.22 + 0.85 * body + 4.5 * rim);
  // Viewing-angle grazing brightening.
  let cosView = abs(dot(rd, omega));
  let graze = 0.72 + 0.45 * pow(1.0 - cosView, 2.0);
  // Relativistic Doppler beaming of the Keplerian flow.
  let rhat = pp / max(r, 1e-4);
  let vdirRaw = cross(omega, rhat);
  let vlen = length(vdirRaw);
  let beta = 0.40 * sqrt(DISK_RIN / max(r, DISK_RIN));
  let v = select(vec3f(0.0), vdirRaw / max(vlen, 1e-4) * beta, vlen > 1e-4);
  let D = dopplerFactor(v, -rd);
  let dop = pow(clamp(D, 0.45, 2.2), 2.35);
  let warm = smoothstep(DISK_RIN + 0.15, DISK_ROUT, r);
  let hotIn = vec3f(0.92, 0.96, 1.0);
  let mid = vec3f(0.55, 0.74, 1.0);
  let coolOut = vec3f(0.16, 0.28, 1.0);
  var tint = mix(mix(hotIn, mid, smoothstep(DISK_RIN, 2.2, r)), coolOut, warm);
  // Doppler colour: approaching side whiter/bluer, receding deeper violet.
  tint = mix(tint, vec3f(0.95, 0.98, 1.0), clamp((D - 0.95) * 1.2, 0.0, 0.55));
  tint = mix(tint, vec3f(0.48, 0.38, 1.0), clamp((0.95 - D) * 1.1, 0.0, 0.45));
  // Hot inner rim stays near white regardless of radius.
  tint = mix(tint, vec3f(0.96, 0.98, 1.0), clamp(rim * 0.8, 0.0, 0.85));
  return tint * (prof * lanes * arcs * graze * dop) * params.diskI * params.radiance * 0.13;
}

// Inclined accretion disk in the spin-equatorial plane, plus a cheap secondary
// lensed image: rays grazing the apparent limb sample the bent backward ray
// from their closest approach, wrapping the far-side disk around the shadow.
fn accretionDisk(
  ro: vec3f, rd: vec3f, src: vec3f, rho: f32, b: f32, px: f32, robs: f32,
  omega: vec3f, t: f32,
) -> vec3f {
  if (params.diskOn < 0.5 || params.diskI <= 0.001) {
    return vec3f(0.0);
  }
  let denom = dot(rd, omega);
  if (abs(denom) < 1e-4) {
    return vec3f(0.0);
  }
  let refv = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(omega.y) > 0.9);
  let e1 = normalize(cross(omega, refv));
  let e2 = cross(omega, e1);

  // Direct image: solve the warped mid-plane (two fixed-point steps).
  var tt = -dot(ro, omega) / denom;
  for (var it = 0; it < 2; it = it + 1) {
    let p = ro + rd * tt;
    let pp = p - omega * dot(p, omega);
    let h = diskHeight(pp, e1, e2, t);
    tt = tt - (dot(p, omega) - h) / denom;
  }
  // Occlusion by the apparent star disc (analytic 1 px coverage of the limb).
  let hitStar = rho < robs;
  let starEntry = select(1e9, -b - sqrt(max(robs * robs - rho * rho, 0.0)), hitStar);
  let starCov = select(0.0, clamp((robs - rho) / max(px, 1e-6) + 0.5, 0.0, 1.0), hitStar);
  var vis = 1.0;
  if (tt > starEntry) {
    vis = 1.0 - starCov;
  }
  var col = vec3f(0.0);
  if (tt > 0.0 && vis > 0.0) {
    let p = ro + rd * tt;
    let pp = p - omega * dot(p, omega);
    col = col + diskSample(pp, omega, e1, e2, rd, t) * vis;
  }

  // Secondary lensed image around the shadow: thin arc of the far-side disk
  // hugging the limb.
  let ringR = rho / robs;
  if (ringR > 0.96 && ringR < 1.55) {
    let wLens = smoothstep(0.96, 1.03, ringR) * (1.0 - smoothstep(1.35, 1.55, ringR));
    let denS = dot(src, omega);
    if (wLens > 0.0 && abs(denS) > 3e-3) {
      let pc = ro + rd * (-b);
      var tS = -dot(pc, omega) / denS;
      for (var it2 = 0; it2 < 2; it2 = it2 + 1) {
        let p2 = pc + src * tS;
        let pp2 = p2 - omega * dot(p2, omega);
        let h2 = diskHeight(pp2, e1, e2, t);
        tS = tS - (dot(p2, omega) - h2) / denS;
      }
      if (tS > 0.0) {
        let p2 = pc + src * tS;
        let pp2 = p2 - omega * dot(p2, omega);
        col = col + diskSample(pp2, omega, e1, e2, src, t) * wLens * 0.5;
      }
    }
  }
  return col;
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
  let t = params.time;
  let layer = params.layer > 0.5;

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
  let axis = normalize(-ro);

  // Point-mass lens mapping around the star. The visual Einstein radius is
  // widened past the apparent photosphere so the primary/secondary images,
  // stretched arcs and the Einstein ring read around the limb.
  let te = params.thetaE * 1.32;
  let te2 = te * te;
  let theta = acos(clamp(dot(rd, axis), -1.0, 1.0));
  let thMax = max(theta, 1e-4);
  let thS = thMax - te2 / thMax;
  let absS = max(abs(thS), 1e-4);
  let tang = thMax / absS;
  let radial = 1.0 / (1.0 + te2 / (thMax * thMax));
  let localXY = vec2f(dot(rd, right), dot(rd, up));
  let az = normalize(localXY + vec2f(1e-6, 0.0));
  let src = normalize(
    right * (sin(thS) * az.x) + up * (sin(thS) * az.y) + axis * cos(thS),
  );
  let stretch = clamp(tang, 1.0, 4.0);
  // Secondary (inverted, demagnified) image annulus between limb and Einstein
  // ring: calmer brightness and no extra mip sharpening so it reads as arcs.
  let secondary = 1.0 - smoothstep(-0.025, 0.005, thS);
  // Source-space pixel footprint of the lensed sky (sharpen the map mip where
  // the lens magnifies the background).
  let srcPix = pixAng * max(clamp(radial, 0.25, 2.0), 1.0 / max(tang, 1.0));
  let pixSky = mix(srcPix, pixAng * 1.25, secondary);

  // Background: lensed starfield (skipped in map-tile layer mode so the map
  // background shows through).
  var col = vec3f(0.0);
  if (!layer) {
    let sky = starfield(src, stretch, pixSky, skyTex, skySamp);
    col = spaceColor + sky * (1.18 * mix(1.0, 0.58, secondary));
  }

  // --- Star surface ---------------------------------------------------------
  let cov = clamp((robs - rho) / px + 0.5, 0.0, 1.0);
  if (cov > 0.0) {
    let q = clamp(rho / robs, 0.0, 1.0);
    let ca = sqrt(max(1.0 - q * q, 0.0)); // cos(alpha), alpha = asin(q)
    // Beloborodov: 1-cos(alpha) = (1-cos(psi))*(1-rs/R), giving the local
    // surface point for each ray (> hemisphere visible).
    let cosPsi = 1.0 - (1.0 - ca) / k;
    let psi = acos(clamp(cosPsi, -1.0, 1.0));
    let n = vec3f(sin(psi) * az.x, sin(psi) * az.y, cos(psi));
    let nb = rotAxis(n, omega, -params.phase);

    // Hot magnetic polar caps (body-fixed, irregular boundary, bright core and
    // a thin auroral ring at the cap edge).
    let cm = dot(nb, frame.m);
    let capAng = acos(clamp(abs(cm), 0.0, 1.0));
    let capNoise = perlin3d(nb * 6.5 + vec3f(t * 0.05, 0.0, 0.0));
    let capRad = 0.33 + 0.05 * capNoise;
    let cap = 1.0 - smoothstep(capRad * 0.35, capRad * 1.02, capAng + 0.035 * capNoise);
    let capRing = smoothstep(capRad * 0.74, capRad * 0.97, capAng + 0.025 * capNoise)
                * (1.0 - smoothstep(capRad * 0.97, capRad * 1.17, capAng + 0.025 * capNoise));
    let capCore = 1.0 - smoothstep(0.0, capRad * 0.34, capAng + 0.03 * capNoise);
    let capHalo = exp(-pow(capAng / (capRad * 2.6), 2.0));

    // Crust field and gentle relief normal (finite differences on the sphere).
    let t1 = normalize(cross(nb, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(nb.y) > 0.9)));
    let t2 = cross(nb, t1);
    let e = 0.007;
    let h0 = crustField(nb, t);
    let h1 = crustField(normalize(nb + t1 * e), t);
    let h2 = crustField(normalize(nb + t2 * e), t);
    let grad = ((h1 - h0) * t1 + (h2 - h0) * t2) / e;
    let gLen = length(grad);
    let nbp = normalize(nb - grad * (0.010 / (1.0 + gLen * 0.35)));
    let nc = rotAxis(nbp, omega, params.phase);
    let key = normalize(vec3f(-0.45, 0.55, 0.70));
    let relief = clamp(0.94 + 0.14 * dot(nc, key), 0.80, 1.08);

    // Spin Doppler beaming: approaching side brighter and bluer, receding
    // side dimmer and deeper blue.
    let spinRaw = cross(omega, n);
    let spinLen = length(spinRaw);
    let betaS = 0.28 * spinLen;
    let vS = select(vec3f(0.0), spinRaw / max(spinLen, 1e-4) * betaS, spinLen > 1e-4);
    let D = dopplerFactor(vS, -rd);
    let beamI = pow(clamp(D, 0.60, 1.65), 2.55);

    // Limb darkening on the apparent impact angle plus gravitational redshift
    // dimming (normalised so the surface remains luminous).
    let mu = clamp(ca, 0.0, 1.0);
    let limbDark = 0.26 + 0.74 * pow(mu, 0.65);
    let red = pow(k, 0.85);

    let coolT = vec3f(0.04, 0.13, 1.0);
    let midRaw = blackbodyWB(params.temp, 10500.0);
    let midLum = dot(midRaw, vec3f(0.2126, 0.7152, 0.0722));
    let midT = mix(vec3f(midLum), midRaw, 2.25);
    let hotT = vec3f(0.82, 0.93, 1.0);
    let capHeat = clamp(cap * 1.05 + capRing * 0.35 + capCore * 0.70 + capHalo * 0.25, 0.0, 1.5);
    let heat = clamp(0.16 + 0.72 * h0 + 0.10 * (relief - 0.94) + capHeat * 0.90, 0.0, 1.7);
    var tint = mix(coolT, midT, smoothstep(0.10, 0.72, heat));
    tint = mix(tint, hotT, smoothstep(0.72, 1.12, heat));
    // Gravitational redshift + limb cooling: outer edge leans deeper blue;
    // Doppler colour: approaching side whiter, receding deeper violet.
    tint = mix(tint, vec3f(0.08, 0.14, 0.85), (1.0 - smoothstep(0.0, 0.50, mu)) * 0.35);
    tint = mix(tint, vec3f(0.88, 0.96, 1.0), clamp((D - 1.0) * 1.1, 0.0, 0.42));
    tint = mix(tint, vec3f(0.16, 0.22, 0.85), clamp((1.0 - D) * 1.0, 0.0, 0.35));

    let reliefI = mix(0.92, 1.06, clamp((relief - 0.80) / 0.28, 0.0, 1.0));
    let crustI = 0.10 + 0.92 * pow(clamp(h0, 0.0, 1.4), 1.38);
    let glowI = crustI * limbDark * beamI * reliefI * red * 0.58;
    let hotI = (0.80 * cap + 0.45 * capRing + 0.65 * capCore + 0.12 * capHalo)
             * (0.72 + 0.42 * clamp(h0, 0.0, 1.2)) * beamI * red * 0.95;
    // Thin grazing-emission caustic just inside the apparent limb, Doppler
    // weighted toward the approaching limb.
    let q2 = rho / robs;
    let ringDir = right * az.x + up * az.y;
    let ringSide = dot(cross(omega, ringDir), -rd);
    let ringMul = 0.78 + 0.48 * clamp(ringSide * 1.5, -1.0, 1.0);
    let limbRim = smoothstep(0.975, 1.0, q2) * (0.40 + 0.60 * beamI) * ringMul;
    var star = tint * (glowI + hotI) * params.radiance;
    star = mix(star, vec3f(0.86, 0.95, 1.0) * params.radiance * 1.15 * red, limbRim * 0.10);
    col = mix(col, star, cov);
  }

  // --- Photon ring / scattered magnetosphere halo ----------------------------
  let dPx = (rho - robs) / max(px, 1e-6);
  let pr1 = exp(-pow((dPx - 0.8) / 0.90, 2.0));
  let pr2 = exp(-pow((dPx - 3.0) / 3.0, 2.0)) * 0.10;
  let ringDirP = right * az.x + up * az.y;
  let ringSideP = dot(cross(omega, ringDirP), -rd);
  let ringMulP = 0.80 + 0.45 * clamp(ringSideP * 1.5, -1.0, 1.0);
  let ringI = (pr1 + pr2) * smoothstep(-0.7, 0.9, dPx) * params.radiance * 0.13 * ringMulP;
  col = col + vec3f(0.62, 0.80, 1.0) * ringI;
  let haloG = exp(-max(rho - robs, 0.0) * 2.4) * smoothstep(0.0, 0.02, rho);
  col = col + vec3f(0.36, 0.55, 1.0) * (haloG * params.radiance * 0.028);

  // --- Jets and accretion disk ----------------------------------------------
  var tEnd = 1e9;
  if (rho < robs) {
    tEnd = -b - sqrt(max(robs * robs - rho * rho, 0.0));
  }
  let jit = hash1(dot(frag.xy, vec2f(0.1031, 0.11369)));
  col = col + beams(ro, rd, tEnd, mw, t, jit) * params.radiance * 0.19;
  col = col + accretionDisk(ro, rd, src, rho, b, px, robs, omega, t);

  // Faint haze around the star (hot magnetosphere); in layer mode the output
  // alpha instead carries the apparent photosphere coverage for premultiplied
  // compositing over the map background.
  let haze = exp(-max(rho - robs, 0.0) * 1.2) * 0.35;
  if (layer) {
    var fade = 1.0;
    if (params.lens.z > 0.0) {
      let d = length(ndc);
      fade = 1.0 - smoothstep(0.72 * params.lens.z, params.lens.z, d);
    } else {
      fade = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    }
    // lens.w: near-camera opacity of the map tile (0 = unset, fully opaque).
    fade = fade * select(1.0, params.lens.w, params.lens.w > 0.0);
    return vec4f(col * fade, cov * fade);
  }
  return vec4f(col, haze);
}
