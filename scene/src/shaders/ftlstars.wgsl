// Velocity streaks: each star is a quad from its tail (deeper in z) to its
// head. Trail length grows with velocity squared, so at rest they are dots.

struct View {
  aspect: f32,
  tanHalf: f32,
  velocity: f32,
  pad: f32,
  resolution: vec2f,
  pad1: vec2f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  lens: vec4f,
}

// Project a star point expressed in the default camera frame (x right, y up,
// z toward the viewer) through the rotated view camera + principal point.
fn projectStar(p: vec3f, view: View) -> vec3f {
  let right = view.camRight.xyz;
  let up = view.camUp.xyz;
  let fwd = view.camFwd.xyz;
  let xc = p.x * right.x + p.y * right.y - p.z * right.z;
  let yc = p.x * up.x + p.y * up.y - p.z * up.z;
  let depth = p.x * fwd.x + p.y * fwd.y - p.z * fwd.z;
  let d = max(depth, 0.05);
  return vec3f(
    xc / (d * view.tanHalf * view.aspect) + view.lens.x,
    yc / (d * view.tanHalf) + view.lens.y,
    depth,
  );
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> stars: array<vec4f>;

struct VOut {
  @builtin(position) position: vec4f,
  @location(0) across: f32,
  @location(1) along: f32,
  @location(2) color: vec3f,
  @location(3) wpx: f32,
  @location(4) lenPx: f32,
}

@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VOut {
  var al = array<f32, 6>(0.0, 1.0, 0.0, 0.0, 1.0, 1.0);
  var sd = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
  let s = stars[i];
  let zw = 0.5 + s.z * 60.0;
  let trail = view.velocity * view.velocity * 24.0;
  let ztail = zw + trail;
  let xy = s.xy * 3.0;
  let h3 = projectStar(vec3f(xy.x, xy.y, zw), view);
  let t3 = projectStar(vec3f(xy.x, xy.y, ztail), view);
  let head = h3.xy;
  let tail = t3.xy;

  var out: VOut;
  out.position = vec4f(2.0, 2.0, 0.0, 1.0);
  let fadeFar = smoothstep(1.0, 0.82, s.z) * smoothstep(0.0, 0.03, s.z);
  if (fadeFar <= 0.0 || h3.z <= 0.05 || t3.z <= 0.05) {
    return out;
  }
  let c = v % 6u;
  let along = al[c];
  // Direction in isotropic space; fall back to radial at rest.
  var dv = (head - tail) * vec2f(view.aspect, 1.0);
  if (length(dv) < 1e-5) {
    let radial = vec2f(
      xy.x * view.camRight.x + xy.y * view.camRight.y,
      xy.x * view.camUp.x + xy.y * view.camUp.y,
    );
    dv = normalize(radial + vec2f(1e-4, 0.0)) * 1e-3;
  }
  let dir = normalize(dv);
  let nrm = vec2f(-dir.y, dir.x);
  let pxLen = length(dv) * 0.5 * view.resolution.y;
  let widthPx = 1.1 + 1.6 * clamp(s.w, 0.0, 1.0) * clamp(3.0 / zw, 0.0, 1.5);
  let toNdc = 2.0 / view.resolution.y * vec2f(1.0 / view.aspect, 1.0);
  // Extend head by a pixel so dots stay round at rest.
  let p = mix(tail, head, along) + dir * (along * 2.0 - 1.0) * widthPx * toNdc * 1.0;
  let pos = p + nrm * sd[c] * widthPx * toNdc;
  out.position = vec4f(pos, 0.0, 1.0);
  out.across = sd[c];
  out.along = along;

  let tint = mix(vec3f(1.0, 0.92, 0.80), vec3f(0.62, 0.80, 1.0), s.w);
  let shifted = mix(tint, vec3f(0.55, 0.78, 1.0), view.velocity * 0.75);
  let bright = (0.30 + 1.1 * s.w * s.w) * (1.0 + view.velocity * 0.9) * clamp(5.0 / zw, 0.4, 2.2);
  out.color = shifted * bright * fadeFar / (1.0 + pxLen * 0.012);
  out.wpx = widthPx;
  out.lenPx = pxLen;
  return out;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  // Analytic coverage of a capsule (pixel-space signed distance to the
  // head-tail segment, radius = half-width): blends over ~1 px so the streak
  // / dot silhouette is antialiased and dots stay round at rest.
  let x = in.along * (in.lenPx + 2.0 * in.wpx) - in.wpx;
  let y = in.across * in.wpx;
  let dx = max(max(-x, x - in.lenPx), 0.0);
  let sd = sqrt(dx * dx + y * y) - in.wpx;
  let cov = clamp(0.5 - sd, 0.0, 1.0);
  let prof = exp(-in.across * in.across * 2.6);
  let tailFade = pow(clamp(in.along, 0.0, 1.0), 1.7);
  return vec4f(in.color * prof * tailFade * cov, 0.0);
}
