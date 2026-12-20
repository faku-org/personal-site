// Solar prominences and flare loops as continuous plasma ribbons.
//
// Each loop is a camera-facing ribbon whose centre line is the closed-form
// magnetic loop from the CPU loop buffer (same curve as the old particle
// strands: slerp between footpoints A/B elevated by h * sin(pi s)^0.9, with a
// slow sway and an asymmetric bend when a flare loop erupts). Three twisted
// strands per loop read as one homogeneous plasma tube instead of a string of
// sprites: the fragment profile is smooth across the ribbon and the brightness
// varies continuously along it. Footpoints are hot, the apex cooler; flare
// ribbons brighten the feet and widen the arc.

import { perlin2d } from "@vgpu/wgsl-std/noise/perlin";
import { hash1 } from "@vgpu/wgsl-std/hash";
import { blackbodyWB, rotY } from "./common.wgsl";

struct Loop {
  a: vec4f, // footpoint A xyz, max height
  b: vec4f, // footpoint B xyz, period (s)
  c: vec4f, // phase, width, strength, flare weight (1 = eruption loop)
  d: vec4f, // cycle start (s), lifecycle period (s), temperature shift (K), seed
}

struct Params {
  time: f32,
  spin: f32,
  aspect: f32,
  tanHalf: f32,
  radiance: f32,
  white: f32,
  pad0: f32,
  pad1: f32,
  erupt: vec4f, // x = eruption start (s), y = eject 1 / drain 0, z = seed, w = intensity
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  lens: vec4f,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> loops: array<Loop>;

const PI: f32 = 3.14159265;
const GRADE: f32 = 0.6;

fn tint(T: f32) -> vec3f {
  return blackbodyWB(T * GRADE, params.white);
}

struct VOut {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) across: f32,
  @location(2) s: f32,
  @location(3) color: vec4f, // rgb premultiplied, a = haze weight
  @location(4) flow: vec4f, // x = seed, y = strand, z = env, w = 0
}

// Curve centre at parameter s. Mirrors the strand formula in sunsim.wgsl.
fn loopPoint(L: Loop, li: f32, strand: f32, s: f32, time: f32, spin: f32) -> vec3f {
  let A = normalize(L.a.xyz);
  let B = normalize(L.b.xyz);
  let seed = L.d.w;
  let theta = acos(clamp(dot(A, B), -0.9999, 0.9999));

  // Lifecycle: birth grows from the surface, mature holds, death sinks.
  let period = max(L.d.y, 1.0);
  let lc = clamp((time - L.d.x) / period, 0.0, 1.0);
  let growth = smoothstep(0.0, 0.30, lc);
  let death = smoothstep(0.78, 1.0, lc);
  var hMul = mix(0.08, 1.0, growth) * (1.0 - 0.65 * death);

  // Flare loops: eruption envelope.
  let isFlare = L.c.w > 0.5;
  let eAge = time - params.erupt.x;
  let eject = params.erupt.y > 0.5;
  var eRise = 0.0;
  if (isFlare && eAge > 0.0 && eAge < 10.0) {
    eRise = smoothstep(0.0, 2.2, eAge) * params.erupt.w;
    if (eject) {
      hMul = hMul * (1.0 + 1.9 * eRise);
    } else {
      let peak = sin(PI * clamp(eAge / 6.0, 0.0, 1.0));
      hMul = hMul * (1.0 + 1.1 * peak * params.erupt.w);
    }
  }
  let flare = eRise;
  let h = L.a.w * hMul;

  let base = (sin((1.0 - s) * theta) * A + sin(s * theta) * B) / sin(theta);
  let arc = max(sin(PI * s), 0.0);
  let tangentSide = normalize(cross(A, B));
  let up = normalize(base);

  let thick = L.c.y * (0.45 + 0.9 * clamp(0.5 + perlin2d(vec2f(s * 5.0, li * 3.7)), 0.0, 1.2));
  // Twisted strands around the loop axis.
  let phase = strand * 2.0943951 + f32(li) * 0.7;
  let phi = phase + s * 3.7;
  let rs = hash1(strand * 3.1 + li * 1.37 + 7.0);
  let rad = thick * (0.38 + 0.28 * rs) * (0.4 + 0.6 * arc);
  let radial = 1.0 + h * pow(arc, 0.9) + sin(phi) * rad * arc;
  let lateral = cos(phi) * rad * (0.3 + 0.7 * arc);
  var pos = base * radial + tangentSide * lateral;
  // Slow mature sway: the apex wanders a little.
  pos = pos + tangentSide * (sin(time * (0.35 + 0.25 * rs) + seed * 31.0) * 0.08 * thick * arc * growth);
  if (isFlare && flare > 0.001) {
    let bendSign = select(-1.0, 1.0, hash1(seed * 7.0 + 3.0) > 0.5);
    let bendAmt = flare * pow(arc, 1.6) * L.a.w * (0.55 + 0.5 * hMul) * select(1.0, 1.35, eject);
    pos = pos + tangentSide * bendSign * bendAmt;
  }
  return rotY(pos, spin);
}

fn project(p: vec3f, cam: vec3f) -> vec4f {
  let rel = p - cam;
  let depth = dot(rel, params.camFwd.xyz);
  let f = 1.0 / (depth * params.tanHalf);
  let center = vec2f(
    dot(rel, params.camRight.xyz) * f / params.aspect + params.lens.x,
    dot(rel, params.camUp.xyz) * f + params.lens.y,
  );
  return vec4f(center, 0.0, 1.0);
}

@vertex fn vs_main(
  @builtin(vertex_index) vi: u32,
  @builtin(instance_index) ii: u32,
) -> VOut {
  let SEGS: u32 = 84u;
  let STRANDS: u32 = 3u;
  let li = f32(ii / STRANDS);
  let strand = f32(ii % STRANDS);
  let L = loops[u32(li)];
  let seg = vi / 6u;
  let k = vi % 6u;
  // Two triangles of the segment quad: (s0,-1)(s0,1)(s1,-1) / (s1,-1)(s0,1)(s1,1).
  var corner = array<vec2f, 6>(
    vec2f(0.0, -1.0), vec2f(0.0, 1.0), vec2f(1.0, -1.0),
    vec2f(1.0, -1.0), vec2f(0.0, 1.0), vec2f(1.0, 1.0),
  );
  let c = corner[k];
  let s = (f32(seg) + c.x) / f32(SEGS);
  let t = params.time;
  let spin = params.spin;

  // Lifecycle / eruption envelope (mirrors loopPoint).
  let period = max(L.d.y, 1.0);
  let lc = clamp((t - L.d.x) / period, 0.0, 1.0);
  let growth = smoothstep(0.0, 0.30, lc);
  let death = smoothstep(0.78, 1.0, lc);
  var env = smoothstep(0.0, 0.08, lc) * (1.0 - death);
  let isFlare = L.c.w > 0.5;
  let eAge = t - params.erupt.x;
  let eject = params.erupt.y > 0.5;
  var eRise = 0.0;
  var eEnv = 1.0;
  if (isFlare && eAge > 0.0 && eAge < 10.0) {
    eRise = smoothstep(0.0, 2.2, eAge) * params.erupt.w;
    if (eject) {
      eEnv = 1.0 - smoothstep(2.6, 5.0, eAge);
    } else {
      eEnv = 1.0 - smoothstep(4.5, 7.0, eAge);
    }
    env = env * eEnv;
  }
  let flare = eRise;

  let P = loopPoint(L, li, strand, s, t, spin);
  let ds = 0.006;
  let Pa = loopPoint(L, li, strand, max(s - ds, 0.0), t, spin);
  let Pb = loopPoint(L, li, strand, min(s + ds, 1.0), t, spin);
  let tangent = normalize(Pb - Pa + vec3f(1e-6, 0.0, 0.0));
  let cam = params.camPos.xyz;
  let viewDir = normalize(cam - P);
  let side = normalize(cross(tangent, viewDir) + vec3f(1e-5, 0.0, 0.0));

  let arc = max(sin(PI * s), 0.0);
  // Half width: a smooth plasma tube, thicker at the apex and during flares.
  let halfW = L.c.y * 0.34 * (0.45 + 0.55 * arc) * (0.55 + 0.45 * env) * (1.0 + 0.5 * flare) + 0.0015;
  let Pw = P + side * (c.y * halfW);

  // Colour: blackbody ramp (hot footpoints, cooler apex) with flare ribbons.
  let ribbonW = 0.05 + 0.05 * flare;
  let r0 = (s - 0.06) / ribbonW;
  let r1 = (s - 0.94) / ribbonW;
  let ribbon = (exp(-r0 * r0) + exp(-r1 * r1)) * flare;
  let T = mix(7200.0, 3800.0, smoothstep(0.0, 0.7, arc)) + L.d.z + 900.0 * flare + 2200.0 * ribbon;
  let col = tint(max(T, 1800.0));
  let strength = L.c.z * (0.55 + 0.45 * growth) * env;
  let lum = (1.35 + 0.55 * arc + 0.7 * flare + 3.2 * ribbon);

  var out: VOut;
  out.world = Pw;
  out.across = c.y;
  out.s = s;
  out.flow = vec4f(L.d.w, strand + li * 3.0, env, 0.0);
  // Haze alpha matches the old particle mask scale so the post pass still bends the limb air.
  let alpha = strength * lum * 0.06;
  out.color = vec4f(col * (strength * lum * 0.55), alpha);

  let cam2 = cam;
  let rel = Pw - cam2;
  let depth = dot(rel, params.camFwd.xyz);
  if (depth <= 0.08) {
    out.position = vec4f(2.0, 2.0, 0.0, 1.0);
    return out;
  }
  out.position = project(Pw, cam2);
  return out;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  // Soft cross-ribbon profile: fades to zero before the ribbon edge.
  let a2 = in.across * in.across;
  let soft = pow(max(1.0 - a2, 0.0), 1.6);
  let core = exp(-a2 * 2.4);
  let profile = soft * 0.65 + core * 0.35;
  if (profile <= 0.002) {
    discard;
  }

  // Continuous plasma modulation (smooth 2D noise along the loop; never dotted).
  let t = params.time;
  let foo = perlin2d(vec2f(in.s * 6.5, in.flow.x * 23.0 + in.flow.y * 1.7));
  let foo2 = perlin2d(vec2f(in.s * 14.0 + t * 0.12, in.flow.x * 11.0 + in.flow.y));
  // Plasma siphons along the loop: slow bright bands drift footpoint -> apex.
  let flowBand = 0.5 + 0.5 * sin(in.s * 12.0 - t * (0.9 + 0.5 * in.flow.x) + in.flow.y * 2.1);
  let dens = clamp(0.82 + 0.22 * foo + 0.12 * foo2 + 0.1 * flowBand, 0.5, 1.25);

  // Occlusion by the solar sphere: behind the disc hidden, in front dimmed
  // (plasma seen against the photosphere is mostly absorption).
  let cam = params.camPos.xyz;
  let rel = in.world - cam;
  let len = length(rel);
  let dn = rel / max(len, 1e-5);
  let bq = dot(cam, dn);
  let disc = bq * bq - (dot(cam, cam) - 1.0);
  var dim = 1.0;
  if (disc > 0.0) {
    let th = -bq - sqrt(disc);
    if (th > 0.0 && th < len - 0.004) {
      discard;
    }
    dim = 0.12;
  }
  let c = in.color * profile * dens * dim;
  return vec4f(c.rgb, c.a * profile * dens * dim);
}
