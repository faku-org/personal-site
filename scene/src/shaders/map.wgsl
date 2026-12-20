// System map background: procedural galaxy (moderate Milky Way band + twinkling
// point stars), selection / hover rings around the projected bodies, and the Salto
// probe symbol. The bodies themselves are real scene layers drawn over this
// background by the renderer (transparent layer tiles), and orbit arcs are drawn
// by orbits.wgsl, so this shader is only the backdrop and the UI rings.
//
// Bodies buffer (see scene/src/map.ts): two vec4f per body, in MAP_BODIES order.
// The first holds (x, y, r, index) in isotropic NDC units (x in [-aspect, aspect],
// y in [-1, 1], y up) with the 3D map camera + pan already applied.

import { galaxySky } from "./common.wgsl";

struct Params {
  time: f32,
  aspect: f32,
  selected: f32, // index in MAP_BODIES (0 = Sun): the stop you are at
  highlight: f32, // index under the pointer / focused in the route (-1 none)
  moon: f32, // Luna's visibility 0..1
  px: f32, // iso units per CSS pixel (2 / canvas height)
  skyTan: f32, // tan(half vertical fov) of the galaxy backdrop
  panSky: f32, // vertical pan parallax shift of the backdrop (iso units)
  camRight: vec4f, // world -> view right row
  camUp: vec4f,
  camFwd: vec4f,
  // xy = principal point of the map camera (iso units from the canvas centre, y up): the panel's
  // free-area centre in a body view, the canvas centre in the map. z = radiance gain of everything
  // drawn here (the map's exposure over the composite's, so the sky keeps its brightness in a body
  // view). w = opacity of the selection ring (the body view has the page's own halo instead).
  pc: vec4f,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> bodies: array<vec4f>;

const N: i32 = 9;
const PROBE: i32 = 7;

// Selection ring (double, the halo's language) or hover ring (single, softer) around a disc. The
// gap is capped so the giant Sun's ring hugs its limb (MapLabels mirrors this formula).
fn ringCover(d: f32, r: f32, px: f32, double: bool) -> f32 {
  let pad = max(7.0 * px, min(r * 0.2, 18.0 * px));
  let ring = 1.0 - smoothstep(0.6 * px, 1.5 * px, abs(d - (r + pad)));
  if (!double) {
    return ring * 0.5;
  }
  let ring2 = 1.0 - smoothstep(0.5 * px, 1.3 * px, abs(d - (r + pad * 1.7)));
  return ring * 0.82 + ring2 * 0.18;
}

// Salto (roadmap): deep-space probe marker, small bright diamond with a faint inbound trail.
fn probeCol(q: vec2f, t: f32) -> vec3f {
  let diamond = abs(q.x) + abs(q.y);
  let core = 1.0 - smoothstep(0.42, 0.72, diamond);
  let ring = 1.0 - smoothstep(0.06, 0.2, abs(diamond - 0.95));
  let tw = 0.75 + 0.25 * sin(t * 2.1);
  let c = vec3(0.88, 0.93, 1.0) * (core * (1.5 + 0.6 * tw)) + vec3(0.72, 0.82, 1.0) * ring * 0.55;
  let ty = q.y * 7.0;
  let trail = exp(-ty * ty) * smoothstep(0.6, 1.0, q.x) * (1.0 - smoothstep(1.0, 3.2, q.x));
  return c + vec3(0.62, 0.74, 1.0) * trail * 0.4 * tw;
}

// Finder glow of a body too small to read as a disc (a starmap marker): a soft halo in the body's own
// colour around its projected disc, gone once the disc is big enough to find itself. The Sun, the probe
// and the pulsar carry their own light.
fn markerTint(i: i32) -> vec3f {
  switch (i) {
    case 1: { return vec3f(0.55, 0.74, 1.0); }  // Tierra
    case 2: { return vec3f(0.78, 0.8, 0.86); }  // Luna
    case 3: { return vec3f(1.0, 0.55, 0.38); }  // Marte
    case 4: { return vec3f(1.0, 0.84, 0.64); }  // Jupiter
    case 5: { return vec3f(1.0, 0.9, 0.68); }   // Saturno
    default: { return vec3f(0.5, 0.68, 1.0); }  // Neptuno
  }
}

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) frag: vec4f) -> @location(0) vec4f {
  let t = params.time;
  let px = params.px;
  let p = vec2f((uv.x * 2.0 - 1.0) * params.aspect, 1.0 - uv.y * 2.0);
  let sel = i32(round(params.selected));
  let hov = i32(round(params.highlight));

  // Background: procedural galaxy, sampled through the map camera's orientation so it turns with the
  // map, around the camera's principal point (the stars are infinitely far behind).
  let skyP = p - params.pc.xy - vec2f(0.0, params.panSky);
  let rd = normalize(
    params.camFwd.xyz +
    params.camRight.xyz * (skyP.x * params.skyTan) +
    params.camUp.xyz * (skyP.y * params.skyTan)
  );
  var col = galaxySky(rd, t, px * params.skyTan, 1.0);

  // Salto probe symbol (drawn as light, added, faded before the edge of its reach).
  let C = bodies[PROBE * 2].xy;
  let r = bodies[PROBE * 2].z;
  let d = length(p - C);
  let reach = r * 3.4;
  if (d < reach) {
    let q = (p - C) / r;
    // A map marker, not a body: it leaves with the map chrome in another body's view (pc.w).
    let probeOn = select(params.pc.w, 1.0, sel == PROBE);
    col = col + probeCol(q, t) * (1.0 - smoothstep(r * 2.4, reach, d)) * probeOn;
  }

  // Finder glows.
  for (var i = 1; i < N; i = i + 1) {
    if (i == PROBE || i == N - 1 || (i == 2 && params.moon <= 0.5)) {
      continue;
    }
    let B = bodies[i * 2];
    let rpx = B.z / px;
    let small = 1.0 - smoothstep(6.0, 26.0, rpx);
    if (small <= 0.0) {
      continue;
    }
    let reach = B.z + 10.0 * px;
    let q = length(p - B.xy) / reach;
    let halo = exp(-q * q * 2.2) * 0.42 + exp(-q * q * 14.0) * 0.5;
    col = col + markerTint(i) * halo * small * params.pc.w;
  }

  // Selected (current stop) and hover rings, around every projected body.
  for (var i = 0; i < N; i = i + 1) {
    if (i != sel && i != hov) {
      continue;
    }
    if (i == 2 && params.moon <= 0.5) {
      continue;
    }
    let B = bodies[i * 2];
    let di = length(p - B.xy);
    col = mix(col, vec3f(1.0, 0.98, 0.94), ringCover(di, B.z, px, i == sel) * params.pc.w);
  }

  return vec4f(col * params.pc.z, 0.0);
}
