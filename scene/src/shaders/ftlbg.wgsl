// FTL backdrop: distant starfield that melts away with velocity, plus a
// tunnel of radial streaks scrolling toward the viewer.

import { fbmPerlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { starfield, cameraRay, spaceColor } from "./common.wgsl";

struct Params {
  aspect: f32,
  tanHalf: f32,
  velocity: f32,
  scroll: f32,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var skySamp: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let rd = cameraRay(uv, params.aspect, params.tanHalf);
  let pixAng = abs(dpdy(uv.y)) * 2.0 * params.tanHalf;
  let v = params.velocity;
  var col = spaceColor + starfield(rd, 1.0, pixAng, skyTex, skySamp) * 0.7 * (1.0 - smoothstep(0.05, 0.55, v));

  let r = length(rd.xy) / max(-rd.z, 0.05);
  let ang = atan2(rd.y, rd.x + 1e-5);
  let u = 0.5 / (r + 0.04) + params.scroll;
  let n = fbmPerlin3d(vec3f(cos(ang) * 3.2, sin(ang) * 3.2, u * 0.8), 3, 2.0, 0.55);
  let streak = pow(clamp(0.5 + 0.9 * n, 0.0, 1.0), 3.0);
  let navy = vec3f(0.0048, 0.0212, 0.0887);
  let sky = vec3f(0.202, 0.521, 0.846);
  let tunnel = mix(navy, sky, streak) * smoothstep(0.05, 0.7, r) * pow(v, 1.5) * 0.22;
  col = col + tunnel + vec3f(0.35, 0.62, 0.95) * exp(-r * 7.0) * v * v * 0.22;
  return vec4f(col, 0.0);
}
