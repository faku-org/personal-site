// Compute: one thread per plasma particle, all closed-form in time so stills
// are reproducible.
//
// Loops: each magnetic loop is a bundle of twisted strands. Particles sit on a
// strand; the strand's density is eroded by noise that is advected along the
// loop at the flow speed, so knots and gaps of plasma travel up one leg (siphon
// flow) or drain from the apex down both legs (coronal rain). Thickness varies
// along the loop. Colour is a blackbody ramp: hot footpoints, cool apex.
//
// CME: three-part structure (bright leading shell with filaments, cavity,
// bright prominence core) expanding inside a cone, fading as it grows.
//
// Output per particle: (pos.xyz, size), (premultiplied rgb, haze).

import { hash3 } from "@vgpu/wgsl-std/hash";
import { perlin2d, perlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { rotY, blackbodyWB } from "./common.wgsl";

struct Loop {
  a: vec4f,   // footpoint A xyz, max height
  b: vec4f,   // footpoint B xyz, period (s, legacy)
  c: vec4f,   // phase, width, strength, flare weight (1 = eruption loop)
  d: vec4f,   // cycle start (s), lifecycle period (s), temperature shift (K), seed
}

struct Params {
  time: f32,
  spin: f32,
  cmeStart: f32,
  cmeDur: f32,
  loopParticles: u32,
  count: u32,
  perLoop: u32,
  white: f32,
  cmeDir: vec4f,  // xyz, w = flash 0..1
  gains: vec4f,   // x = arc energy gain, y = CME energy gain, z = arc size gain, w = CME size gain
  erupt: vec4f,   // x = eruption start (s), y = eject 1 / drain 0, z = seed, w = intensity
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> loops: array<Loop>;
@group(0) @binding(2) var<storage, read_write> particles: array<vec4f>;

const PI: f32 = 3.14159265;
const STRANDS: u32 = 7u;
const GRADE: f32 = 0.6;
fn tint(T: f32) -> vec3f {
  return blackbodyWB(T * GRADE, params.white);
}

fn loopParticle(i: u32) -> array<vec4f, 2> {
  let li = i / params.perLoop;
  let j = i % params.perLoop;
  let L = loops[li];
  let A = normalize(L.a.xyz);
  let B = normalize(L.b.xyz);
  let t = params.time;
  let r = hash3(vec3f(f32(i), 3.0, 11.0));
  let strand = j % STRANDS;
  let sid = f32(strand) + f32(li) * 13.0;
  let rs = hash3(vec3f(sid, 7.0, 1.0));

  // Lifecycle (per-cycle, regenerated each cycle on the CPU): birth grows the
  // loop slowly from the surface, maturity holds, death sinks and fades it.
  // Ambient loops use d.x/d.y; flare loops (c.w = 1) additionally erupt.
  let seed = L.d.w;
  let period = max(L.d.y, 1.0);
  let lc = clamp((t - L.d.x) / period, 0.0, 1.0);
  let growth = smoothstep(0.0, 0.30, lc);
  let death = smoothstep(0.78, 1.0, lc);
  var env = smoothstep(0.0, 0.08, lc) * (1.0 - death);
  var hMul = mix(0.08, 1.0, growth) * (1.0 - 0.65 * death);

  // Eruption envelope for the designated flare loops at this event site.
  let isFlare = L.c.w > 0.5;
  let eAge = t - params.erupt.x;
  let eject = params.erupt.y > 0.5;
  var eRise = 0.0;
  var eEnv = 1.0;
  if (isFlare && eAge > 0.0 && eAge < 10.0) {
    eRise = smoothstep(0.0, 2.2, eAge) * params.erupt.w;
    if (eject) {
      // The loop expands and is ejected: it fades out as the CME takes over.
      hMul = hMul * (1.0 + 1.9 * eRise);
      eEnv = 1.0 - smoothstep(2.6, 5.0, eAge);
    } else {
      // Failed eruption: rises, then drains back down.
      let peak = sin(PI * clamp(eAge / 6.0, 0.0, 1.0));
      hMul = hMul * (1.0 + 1.1 * peak * params.erupt.w);
      eEnv = 1.0 - smoothstep(4.5, 7.0, eAge);
    }
    env = env * eEnv;
  }
  let flare = eRise;
  let h = L.a.w * hMul;

  // Flow along the strand. Most strands siphon A->B; some drain from the apex.
  let speed = (0.035 + 0.05 * rs.y) * (1.0 + 2.4 * flare);
  let u = fract(r.x + speed * t);
  let drain = rs.z < 0.35;
  let side = select(1.0, -1.0, r.y < 0.5);
  var s = select(u, 0.5 + side * 0.5 * u, drain);
  s = clamp(s, 0.0, 1.0);

  let theta = acos(clamp(dot(A, B), -0.9999, 0.9999));
  let base = (sin((1.0 - s) * theta) * A + sin(s * theta) * B) / sin(theta);
  let arc = sin(PI * s);
  let tangentSide = normalize(cross(A, B));
  let up = normalize(base);

  // Thickness varies along the loop (bulges and necks).
  let thick = L.c.y * (0.45 + 0.9 * clamp(0.5 + perlin2d(vec2f(s * 5.0, f32(li) * 3.7)), 0.0, 1.2));
  // Twisted strands around the loop axis.
  let phi = rs.x * 2.0 * PI + s * (3.0 + 4.0 * rs.y);
  let rad = thick * sqrt(rs.z) * (0.4 + 0.6 * arc);
  let jitter = (r.z - 0.5) * thick * 0.35;
  let radial = 1.0 + h * pow(arc, 0.9) + (sin(phi) * rad + jitter) * arc;
  let lateral = (cos(phi) * rad + jitter) * (0.3 + 0.7 * arc);
  var pos = base * radial + tangentSide * lateral;
  // Slow mature sway: the apex wanders a little (never the same shape twice).
  pos = pos + tangentSide * (sin(t * (0.35 + 0.25 * rs.x) + seed * 31.0) * 0.10 * thick * arc * growth);
  if (isFlare && flare > 0.001) {
    // Asymmetric eruption: apex bends sideways, one leg lifts first.
    let bendSign = select(-1.0, 1.0, hash3(vec3f(seed, 3.0, 7.0)).x > 0.5);
    let legB = hash3(vec3f(seed, 5.0, 1.0)).x > 0.5;
    let legS = select(s, 1.0 - s, legB);
    let bendAmt = flare * pow(arc, 1.6) * L.a.w * (0.55 + 0.6 * hMul) * select(1.0, 1.35, eject);
    pos = pos + tangentSide * bendSign * bendAmt;
    pos = pos + normalize(base) * (flare * L.a.w * 0.85 * smoothstep(0.45, 1.0, legS) * arc);
  }
  pos = rotY(pos, params.spin);

  // Density erosion advected with the flow: knots, gaps and filaments.
  let flowCoord = select(s, abs(s - 0.5), drain);
  let adv = flowCoord * 9.0 - speed * t * 9.0 * select(1.0, -1.0, drain);
  let knot = perlin3d(vec3f(adv, sid * 0.37, f32(li))) + 0.5 * perlin3d(vec3f(adv * 2.7, sid, 3.0));
  let fil2 = perlin3d(vec3f(adv * 1.6 + 9.0, sid * 1.31, f32(li) + 5.0 - t * 0.07));
  let dens = smoothstep(-0.18, 0.45, knot) * (0.45 + 0.7 * smoothstep(-0.35, 0.55, fil2));

  // Footpoints hot, apex cool, plus this loop's own temperature tint.
  // Eruption: two bright flare ribbons at the footpoints, widening as it rises.
  let ribbonW = 0.05 + 0.05 * flare;
  let ribbon = (exp(-pow((s - 0.06) / ribbonW, 2.0)) + exp(-pow((s - 0.94) / ribbonW, 2.0))) * flare;
  let T = mix(7200.0, 3800.0, smoothstep(0.0, 0.7, arc)) + L.d.z + 900.0 * flare + 2200.0 * ribbon;
  let col = tint(max(T, 1800.0));
  let lum = mix(30.0, 14.0, arc) * (1.0 + 0.8 * flare) + ribbon * 55.0;
  var alpha = env * L.c.z * dens * (0.06 + 0.05 * r.z);
  alpha = alpha + env * ribbon * L.c.z * dens * 0.10;
  let size = 0.009 + 0.009 * r.z * (0.5 + arc) * (1.0 + 0.35 * flare);
  return array<vec4f, 2>(vec4f(pos, size), vec4f(col * lum * alpha, alpha * 2.8));
}

fn cmeParticle(i: u32) -> array<vec4f, 2> {
  let k = f32(i - params.loopParticles);
  let r = hash3(vec3f(k, 11.0, 5.0));
  let r2 = hash3(vec3f(k, 23.0, 9.0));
  var out = array<vec4f, 2>(vec4f(0.0, 0.0, 0.0, 0.001), vec4f(0.0));
  let age = params.time - params.cmeStart - r.x * 0.25;
  if (age < 0.0 || age > params.cmeDur) {
    return out;
  }
  let O = normalize(params.cmeDir.xyz);
  let e1 = normalize(cross(O, vec3f(0.0, 1.0, 0.0001)));
  let e2 = cross(O, e1);
  let fade = smoothstep(0.0, 0.5, age) * (1.0 - smoothstep(0.45 * params.cmeDur, params.cmeDur, age));
  let front = 1.04 + 0.30 * pow(age, 1.15);

  // Position on a spherical cap (cone half-angle grows a little with age).
  let cone = 0.42 + 0.05 * age;
  let ca = pow(r.y, 0.3) * cone;
  let az = r.z * 2.0 * PI;
  let dir = normalize(O * cos(ca) + (e1 * cos(az) + e2 * sin(az)) * sin(ca));
  let edgeU = ca / cone; // 0 centre .. 1 rim

  var rad = front;
  var bright = 1.0;
  var T = 5600.0;
  let part = r2.x;
  if (part < 0.62) {
    // Leading shell: thin, bright at the rim (limb-brightened bubble).
    rad = front * (0.93 + 0.07 * r2.y) * (1.0 - 0.12 * edgeU * edgeU);
    bright = 0.15 + 1.6 * pow(edgeU, 4.0);
    let fil = abs(perlin3d(dir * 9.0 + vec3f(0.0, 0.0, age * 0.2)));
    bright = bright * (0.06 + 3.2 * pow(1.0 - fil, 12.0) + 1.1 * pow(1.0 - abs(perlin3d(dir * 23.0 + vec3f(0.0, 0.0, age * 0.35))), 8.0));
  } else if (part < 0.80) {
    // Legs: radial filaments that connect the shell to the surface.
    let leg = floor(r2.y * 9.0);
    let la = (leg + 0.5) / 9.0 * 2.0 * PI;
    let ldir = normalize(O * cos(cone * 0.9) + (e1 * cos(la) + e2 * sin(la)) * sin(cone * 0.9));
    rad = mix(1.03, front * 0.95, r2.z);
    let wob = (hash3(vec3f(k, 2.0, 2.0)) - 0.5) * 0.06;
    out[0] = vec4f(rotY(normalize(ldir + wob) * rad, params.spin), 0.012 + 0.01 * r2.z);
    let col = tint(5200.0) * 3.0;
    let a = fade * 0.025 / (1.0 + 0.4 * rad);
    out[1] = vec4f(col * a, a);
    return out;
  } else {
    // Core: the erupting prominence, dense and cool, trailing the shell.
    rad = 1.03 + (front - 1.03) * (0.45 + 0.15 * r2.y) * (1.0 - 0.3 * edgeU);
    let knot = perlin3d(dir * 14.0 + vec3f(rad * 3.0));
    bright = 2.4 * smoothstep(-0.1, 0.4, knot);
    T = 3900.0 + 1200.0 * exp(-age * 0.5);
  }

  let pos = rotY(dir * rad, params.spin);
  let falloff = 1.0 / (1.0 + 0.55 * (rad - 1.0) * (rad - 1.0));
  let col = tint(T) * bright;
  let a = fade * 0.0045 * falloff;
  out[0] = vec4f(pos, 0.011 + 0.007 * (rad - 1.0) + 0.006 * r2.z);
  out[1] = vec4f(col * a * 18.0, a * 2.0);
  return out;
}

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.count) {
    return;
  }
  var o: array<vec4f, 2>;
  if (i < params.loopParticles) {
    o = loopParticle(i);
    o[1] = o[1] * params.gains.x;
    o[0].w = o[0].w * params.gains.z;
  } else {
    o = cmeParticle(i);
    o[1] = o[1] * params.gains.y;
    o[0].w = o[0].w * params.gains.w;
  }
  particles[i * 2u] = o[0];
  particles[i * 2u + 1u] = o[1];
}
