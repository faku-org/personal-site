// System map orbit arcs: elliptical orbit polylines around the Sun (orbit 1) and
// around Earth (orbit 2, Luna), projected through the same movable 3D map camera
// as projectMap() in scene/src/map.ts. Drawn as thin additive ribbons over the
// galaxy background and under the real body tiles, with a faint full ring plus a
// trail that brightens behind each body (its path, not a grid line).
//
// Buffer (see orbitBuffer in scene/src/map.ts): two vec4f per body, indexed by
// instance_index = body index in MAP_BODIES:
//   orbits[i * 2]     = (body.x, body.y, centre.x, centre.y)
//   orbits[i * 2 + 1] = (rx, ry, orbit, r)
// Ellipse in base world CSS px: centre + (rx cos a, ry sin a). Bodies with orbit 0
// collapse to a degenerate triangle.

struct Params {
  time: f32,
  selected: f32,
  highlight: f32,
  moon: f32,
  ccx: f32, // canvas centre x (CSS px)
  ccy: f32, // canvas centre y (CSS px)
  dist: f32, // camera distance to the map centre (CSS px)
  focal: f32, // focal length (CSS px)
  panY: f32, // vertical world pan (CSS px, <= 0)
  w: f32, // canvas width (CSS px)
  h: f32, // canvas height (CSS px)
  pad0: f32,
  rowX: vec4f, // camera right (world -> view x row)
  rowY: vec4f, // camera up
  rowZ: vec4f, // camera forward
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
  @location(3) info: vec2f, // x = orbit type, y = selected/hover brightness boost
}

// Same projection as projectMap(): world CSS px (y down) to canvas CSS px (y down).
fn project(wx: f32, wy: f32, z: f32) -> vec3f {
  let px = wx - params.ccx;
  let py = -(wy + params.panY - params.ccy);
  let pz = z;
  let depth = max(
    params.dist + px * params.rowZ.x + py * params.rowZ.y + pz * params.rowZ.z,
    params.dist * 0.12
  );
  let xv = px * params.rowX.x + py * params.rowX.y + pz * params.rowX.z;
  let yv = px * params.rowY.x + py * params.rowY.y + pz * params.rowY.z;
  let k = params.focal / depth;
  return vec3f(params.ccx + xv * k, params.ccy - yv * k, depth);
}

@vertex fn vs_main(
  @builtin(vertex_index) vi: u32,
  @builtin(instance_index) inst: u32,
) -> VOut {
  var out: VOut;
  let i = i32(inst);
  let o1 = orbits[i * 2];
  let o2 = orbits[i * 2 + 1];
  let orbit = o2.z;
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
  let cx = o1.z;
  let cy = o1.w;
  let rx = o2.x;
  let ry = o2.y;
  // Bodies on an orbit around Earth (Luna) sit a little over the map plane, like
  // projectMap's z layering; solar orbits lie on the plane itself.
  let z = select(0.0, 26.0, orbit > 1.5);

  let wx = cx + rx * cos(a);
  let wy = cy + ry * sin(a);
  let p = project(wx, wy, z);
  // Screen-space tangent from a nearby point on the ellipse; normal for the ribbon.
  let da = 0.004;
  let a2 = a + da;
  let p2 = project(cx + rx * cos(a2), cy + ry * sin(a2), z);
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
  let ba = atan2(
    (o1.y - cy) / max(ry, 1e-3),
    (o1.x - cx) / max(rx, 1e-3)
  );
  out.bodyAngle = ba;
  let fi = f32(i);
  let boost = select(
    0.0,
    0.05,
    abs(fi - params.selected) < 0.5 || abs(fi - params.highlight) < 0.5
  );
  out.info = vec2f(orbit, boost);
  if (hidden) {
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
  let col = vec3f(0.78, 0.82, 0.9) * (a * cov * moonFade);
  return vec4f(col, 0.0);
}
