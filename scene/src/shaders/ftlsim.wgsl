// Compute: advances the FTL star buffer. Stars fly toward the camera at a
// speed driven by velocity and respawn at the far end with fresh positions.
// stars[i] = (x, y, depth in 0..1, brightness seed)

import { hash3 } from "@vgpu/wgsl-std/hash";

struct Params {
  dt: f32,
  velocity: f32,
  count: u32,
  frameIndex: u32,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> stars: array<vec4f>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= params.count) {
    return;
  }
  var s = stars[i];
  s.z = s.z - params.dt * params.velocity * 1.7;
  if (s.z <= 0.0) {
    s.z = s.z + 1.0;
    let r = hash3(vec3f(f32(i), f32(params.frameIndex), 7.0));
    let ang = r.x * 6.2831853;
    let rad = 0.10 + 1.50 * sqrt(r.y);
    s.x = cos(ang) * rad;
    s.y = sin(ang) * rad;
    s.w = r.z;
  }
  stars[i] = s;
}
