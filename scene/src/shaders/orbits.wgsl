// System map world orbits: circles in the ecliptic plane around the Sun (orbit 1)
// and around Earth (orbit 2, Luna), projected through the same movable 3D map
// camera as projectMap() in scene/src/map.ts. Drawn as thin additive ribbons over
// the galaxy background and under the real body tiles, with a faint full ring plus
// a trail that brightens behind each body (its path, not a grid line).
//
// Buffer (see orbitBuffer in scene/src/map.ts): two vec4f per body, indexed by
// instance_index = body index in MAP_BODIES:
//   orbits[i * 2]     = (centre.x, centre.y, centre.z, orbit radius d)
//   orbits[i * 2 + 1] = (orbit type, phase theta, 0, 0)
// Bodies with orbit 0 collapse to a degenerate triangle.

struct Params {
  time: f32,
  selected: f32,
  highlight: f32,
  moon: f32,
  focal: f32, // focal length (CSS px)
  w: f32, // canvas width (CSS px)
  h: f32, // canvas height (CSS px)
  dist: f32, // camera distance to its target: orbit segments much nearer than it fade out
  cx: f32, // principal point (CSS px)
  cy: f32,
  fade: f32, // 1 - focus weight: a body's own orbit does not cross it in a close view
  gain: f32, // radiance gain (the map's exposure over the composite's)
  camPos: vec4f, // camera position (world units)
  right: vec4f, // camera right
  up: vec4f, // camera up
  fwd: vec4f, // camera forward
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> orbits: array<vec4f>;

const SEG: f32 = 160.0;
const TAU: f32 = 6.28318530718;
const HALF_W: f32 = 1.0; // ribbon half-width, CSS px

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) side: f32,
  @location(1) angle: f32,
  @location(2) bodyAngle: f32,
  @location(3) info: vec2f,
  @location(4) near: f32, // x = orbit type, y = selected/hover brightness boost
}

// Same projection as map.ts: world point -> canvas CSS px (y down), z = view depth.
fn project(world: vec3f) -> vec3f {
  let v = world - params.camPos.xyz;
  let xv = dot(v, params.right.xyz);
  let yv = dot(v, params.up.xyz);
  let zv = dot(v, params.fwd.xyz);
  let inv = 1.0 / max(zv, 0.001);
  let sx = params.cx + xv * params.focal * inv;
  let sy = params.cy - yv * params.focal * inv;
  return vec3f(sx, sy, zv);
}

@vertex fn vs_main(
  @builtin(vertex_index) vi: u32,
  @builtin(instance_index) inst: u32,
) -> VOut {
  var out: VOut;
  let i = i32(inst);
  let o1 = orbits[i * 2];
  let o2 = orbits[i * 2 + 1];
  let orbit = o2.x;
  let theta = o2.y;
  let hidden = orbit < 0.5 || (orbit > 1.5 && params.moon < 0.01);
  let ci = vi % 6u;
  let seg = vi / 6u;
  var e = 0.0;
  var side = -1.0;
  if (ci == 1u || ci == 4u || ci == 5u) {
    e = 1.0;
  }
  if (ci == 2u || ci == 3u || ci == 5u) {
    side = 1.0;
  }
  let a = TAU * (f32(seg) + e) / SEG;
  let cx = o1.x;
  let cy = o1.y;
  let cz = o1.z;
  let d = o1.w;

  let p = project(vec3f(cx + d * cos(a), cy, cz + d * sin(a)));
  // Screen-space tangent from a nearby point on the circle; normal for the ribbon.
  let da = 0.004;
  let a2 = a + da;
  let p2 = project(vec3f(cx + d * cos(a2), cy, cz + d * sin(a2)));
  var tan2 = p2.xy - p.xy;
  if (dot(tan2, tan2) < 1e-8) {
    tan2 = vec2f(1.0, 0.0);
  }
  let tang = normalize(tan2);
  let nrm = vec2f(-tang.y, tang.x);
  let sx = p.x + nrm.x * side * HALF_W;
  let sy = p.y + nrm.y * side * HALF_W;

  out.side = side;
  out.angle = a;
  out.bodyAngle = theta;
  let fi = f32(i);
  let boost = select(
    0.0,
    0.05,
    abs(fi - params.selected) < 0.5 || abs(fi - params.highlight) < 0.5
  );
  out.info = vec2f(orbit, boost);
  out.near = smoothstep(0.3 * params.dist, 0.6 * params.dist, p.z);
  if (hidden || p.z < 0.5 || p2.z < 0.5) {
    out.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return out;
  }
  let ndcX = sx / params.w * 2.0 - 1.0;
  let ndcY = 1.0 - sy / params.h * 2.0;
  out.pos = vec4f(ndcX, ndcY, 0.0, 1.0);
  return out;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  let orbit = in.info.x;
  let boost = in.info.y;
  let cov = 1.0 - smoothstep(0.5, 1.0, abs(in.side));
  let behind = fract((in.bodyAngle - in.angle) / TAU);
  let ahead = 1.0 - behind;
  var a = 0.022 + 0.3 * exp(-behind * 4.0) * (1.0 - exp(-ahead * 160.0));
  a = a + boost;
  let moonFade = select(1.0, clamp(params.moon, 0.0, 1.0), orbit > 1.5);
  let col = vec3f(0.78, 0.82, 0.9) * (a * cov * moonFade * in.near * params.fade * params.gain);
  return vec4f(col, 0.0);
}
