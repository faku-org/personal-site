// Billboard sprites for the plasma buffer written by sunsim.wgsl. Additive
// (premultiplied rgb, alpha accumulates the heat-haze mask), occluded
// analytically by the solar sphere (camera at (0,0,dist)).

struct View {
  aspect: f32,
  tanHalf: f32,
  gain: f32, // radiance gain (1 in the Sun scene; the tile's look ratio on the map)
  pad: f32,
  camPos: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  lens: vec4f,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> particles: array<vec4f>;

struct VOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) color: vec4f,
}

@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  let corner = quad[v];
  let pa = particles[i * 2u];
  let pb = particles[i * 2u + 1u];
  let cam = view.camPos.xyz;
  let rel = pa.xyz - cam;
  let depth = dot(rel, view.camFwd.xyz);

  var out: VOut;
  out.local = corner;
  out.color = vec4f(pb.rgb * view.gain, pb.a);
  out.position = vec4f(2.0, 2.0, 0.0, 1.0);
  if (depth <= 0.05 || pb.a <= 0.0) {
    return out;
  }

  // Segment camera -> particle against the unit sphere.
  let len = length(rel);
  let dn = rel / len;
  let bq = dot(cam, dn);
  let disc = bq * bq - (dot(cam, cam) - 1.0);
  if (disc > 0.0) {
    let th = -bq - sqrt(disc);
    if (th > 0.0 && th < len - 0.004) {
      return out;
    }
    // In front of the disc: plasma seen against the photosphere is mostly
    // absorption (dark filaments), so its emission barely registers.
    out.color = vec4f(pb.rgb * 0.12 * view.gain, pb.a);
  }

  let f = 1.0 / (depth * view.tanHalf);
  let center = vec2f(
    dot(rel, view.camRight.xyz) * f / view.aspect + view.lens.x,
    dot(rel, view.camUp.xyz) * f + view.lens.y,
  );
  let hs = pa.w * f;
  out.position = vec4f(center + vec2f(corner.x * hs / view.aspect, corner.y * hs), 0.0, 1.0);
  return out;
}

@fragment fn fs_main(in: VOut) -> @location(0) vec4f {
  let d2 = dot(in.local, in.local);
  if (d2 > 1.0) {
    discard;
  }
  let g = exp(-d2 * 3.5);
  return in.color * g;
}
