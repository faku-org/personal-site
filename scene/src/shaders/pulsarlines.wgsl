// Dipole field lines r = L sin^2(theta) as thin camera-facing ribbons (one
// instance per line, 6 vertices per segment). Smooth, co-rotating with the
// star, gently twisted into a swept magnetosphere, faintly emissive with a
// soft halo and sparse charge packets travelling along them. Points behind
// the star are bent into their primary lensed image and the star occludes
// the far side with analytic limb coverage.

import { rotAxis, bodyFrame, blackbodyWB } from "./common.wgsl";
import { hash1, hash2 } from "@vgpu/wgsl-std/hash";

struct Params {
  time: f32,
  aspect: f32,
  tanHalf: f32,
  dist: f32,
  phase: f32,
  incl: f32,
  thetaE: f32,
  widthPx: f32,
  resolution: vec2f,
  radiance: f32,
  pad1: f32,
  omega: vec4f,
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  lens: vec4f,
}
@group(0) @binding(0) var<uniform> params: Params;

const SEGMENTS: u32 = 160u;
const MERIDIANS: u32 = 7u;
const PI: f32 = 3.14159265;

struct VOut {
  @builtin(position) position: vec4f,
  @location(0) across: f32,
  @location(1) along: f32,
  @location(2) fade: f32,
  @location(3) id: f32,
  @location(4) wpx: f32,
}

fn shellL(shell: u32) -> f32 {
  return select(5.2, 2.7, shell == 0u);
}

// Returns (ndc.x, ndc.y, visibility).
fn project(P: vec3f) -> vec3f {
  let cam = params.camPos.xyz;
  let right = normalize(params.camRight.xyz);
  let up = normalize(params.camUp.xyz);
  let fwd = normalize(params.camFwd.xyz);
  let rel = P - cam;
  let depth = max(dot(rel, fwd), 0.05);
  let xc = dot(rel, right);
  let yc = dot(rel, up);
  var ndc = vec2f(xc / (depth * params.tanHalf * params.aspect), yc / (depth * params.tanHalf));

  // Primary lensed image for points behind the star plane (depth beyond the origin).
  let w = smoothstep(-1.0, 2.0, dot(P, fwd));
  let ts = length(vec2f(xc, yc)) / depth;
  let ths = atan(ts);
  let thi = 0.5 * (ths + sqrt(ths * ths + 4.0 * params.thetaE * params.thetaE));
  let scale = min(tan(thi) / max(ts, 1e-4), 6.0);
  ndc = ndc * mix(1.0, scale, w) + params.lens.xy;

  // Occlusion by the apparent star disc (radius ~1.31) for the unlensed
  // (front) part.
  var vis = 1.0;
  let len = length(rel);
  let dn = rel / len;
  let bq = dot(cam, dn);
  let disc = bq * bq - (dot(cam, cam) - 1.72);
  if (disc > 0.0) {
    let th = -bq - sqrt(disc);
    if (th > 0.0 && th < len - 0.01) {
      vis = w * 0.6;
    }
  }
  return vec3f(ndc, vis);
}

fn linePoint(line: u32, s: f32) -> vec3f {
  let shell = line / MERIDIANS;
  let k = line % MERIDIANS;
  let L = shellL(shell);
  let omega = normalize(params.omega.xyz);
  let frame = bodyFrame(omega, params.incl);
  let th0 = asin(1.0 / sqrt(L));
  let theta = th0 + s * (PI - 2.0 * th0);
  let r = L * pow(sin(theta), 2.0);
  let base = (f32(k) + 0.5 * f32(shell)) / f32(MERIDIANS) * 2.0 * PI;
  // Swept-back helical twist: strong near the apex, footpoints stay rooted,
  // outer shell twists the other way so the cages braid in depth.
  let sApex = sin(PI * s);
  let tw = select(0.50, -0.32, shell > 0u) * sApex * sApex;
  let breathe = 0.05 * sin(params.time * 0.45 + f32(k) * 1.7 + s * 3.0);
  let phi = base + tw + breathe;
  let body = frame.p1 * (r * sin(theta) * cos(phi))
           + frame.p2 * (r * sin(theta) * sin(phi))
           + frame.m * (r * cos(theta));
  return rotAxis(body, omega, params.phase);
}

@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) line: u32) -> VOut {
  var al = array<f32, 6>(0.0, 1.0, 0.0, 0.0, 1.0, 1.0);
  var sd = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
  let seg = v / 6u;
  let c = v % 6u;
  let s0 = f32(seg) / f32(SEGMENTS);
  let s1 = f32(seg + 1u) / f32(SEGMENTS);
  let a = project(linePoint(line, s0));
  let b = project(linePoint(line, s1));
  let sc = select(s0, s1, al[c] > 0.5);
  let pc = select(a, b, al[c] > 0.5);

  let da = (b.xy - a.xy) * vec2f(params.aspect, 1.0);
  let dl = max(length(da), 1e-6);
  let tdir = da / dl;
  let nrm = vec2f(-tdir.y, tdir.x);
  // Slight taper toward the footpoints and a fuller apex.
  let wpx = params.widthPx * (0.62 + 0.58 * sin(PI * sc));
  let offNdc = nrm * sd[c] * wpx * 2.0 / params.resolution.y * vec2f(1.0 / params.aspect, 1.0);

  var out: VOut;
  out.position = vec4f(pc.xy + offNdc, 0.0, 1.0);
  out.across = sd[c];
  out.along = sc;
  out.fade = pc.z * smoothstep(0.0, 0.05, sc) * (1.0 - smoothstep(0.95, 1.0, sc));
  out.id = f32(line);
  out.wpx = wpx;
  return out;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  // Crisp core with a soft outer halo, both contained inside the quad.
  let a2 = in.across * in.across;
  let prof = 0.74 * exp(-a2 * 3.8) + 0.26 * exp(-a2 * 1.5);
  let h = hash2(vec2f(in.id, 17.0));
  let base = blackbodyWB(28000.0, 6500.0);
  // Brighter near the footpoints (stronger field), faint along the arc.
  let foot = 1.0 - sin(PI * in.along);
  let arc = sin(PI * in.along);
  var col = base * (0.022 + 0.095 * foot * foot + 0.018 * arc);

  // Sparse packets: one per line per cycle, only on some cycles, with a
  // short trailing wake.
  let speed = 0.14 + 0.09 * h.y;
  let x = params.time * speed + h.x * 7.0;
  let cycle = floor(x);
  let on = smoothstep(0.35, 0.65, hash1(cycle * 1.7 + in.id * 3.3));
  let pos = fract(x);
  let d = in.along - pos;
  let wid = 0.008 + 0.004 * h.x;
  let head = exp(-pow(d / wid, 2.0));
  let tail = select(0.0, exp(d / 0.06), d < 0.0) * 0.28;
  col = col + vec3f(0.80, 0.92, 1.0) * (head * 4.6 + tail) * on;
  // Analytic 1 px coverage across the ribbon edge (across is in half-widths of
  // wpx pixels): the Gaussian profile is no longer clipped by the quad edge.
  let edgePx = (1.0 - abs(in.across)) * in.wpx;
  let cov = clamp(edgePx + 0.5, 0.0, 1.0);
  let a = prof * in.fade * cov;
  return vec4f(col * params.radiance * a, 0.0);
}
