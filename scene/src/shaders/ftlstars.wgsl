// Velocity streaks: each star is a quad from its tail (deeper in z) to its
// head. Trail length grows with velocity squared, so at rest they are dots.

struct View {
  aspect: f32,
  tanHalf: f32,
  velocity: f32,
  pad: f32,
  resolution: vec2f,
  pad1: vec2f,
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
  let k = vec2f(1.0 / (view.tanHalf * view.aspect), 1.0 / view.tanHalf);
  let head = xy / zw * k;
  let tail = xy / ztail * k;

  var out: VOut;
  out.position = vec4f(2.0, 2.0, 0.0, 1.0);
  let fadeFar = smoothstep(1.0, 0.82, s.z) * smoothstep(0.0, 0.03, s.z);
  if (fadeFar <= 0.0) {
    return out;
  }
  let c = v % 6u;
  let along = al[c];
  // Direction in isotropic space; fall back to radial at rest.
  var dv = (head - tail) * vec2f(view.aspect, 1.0);
  if (length(dv) < 1e-5) {
    dv = normalize(xy + vec2f(1e-4, 0.0)) * 1e-3;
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
