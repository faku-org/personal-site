// FTL backdrop: distant starfield that melts away with velocity, plus a
// tunnel of radial streaks scrolling toward the viewer.
//
// The starfield is sampled through the relativistic aberration of a moving
// observer: the pixel ray is the observed direction (angle theta' from the
// direction of travel), mapped back to the rest-frame direction with
//   cos theta = (cos theta' - beta) / (1 - beta cos theta')
// so the field compresses toward the centre and the edges go empty. Its
// Doppler factor D = 1 / (gamma (1 - beta cos theta')) shifts the stars'
// blackbody temperature and beams them (ftlBeam, clamped D^2). `params.lens.z` is the
// Distorsion strength (0 = none: no aberration, no Doppler), beta scales with
// `params.velocity`.

import { fbmPerlin3d } from "@vgpu/wgsl-std/noise/perlin";
import { starfieldDoppler, spaceColor, ftlBeta, ftlBeam, ftlMag } from "./common.wgsl";

struct Params {
  aspect: f32,
  tanHalf: f32,
  velocity: f32,
  scroll: f32,
  camRight: vec4f,
  camUp: vec4f,
  camFwd: vec4f,
  lens: vec4f,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var skyTex: texture_2d<f32>;
@group(0) @binding(2) var skySamp: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ndc = vec2f(((uv.x * 2.0 - 1.0) - params.lens.x) * params.aspect, (1.0 - uv.y * 2.0) - params.lens.y);
  let rd0 = normalize(params.camFwd.xyz + (params.camRight.xyz * ndc.x + params.camUp.xyz * ndc.y) * params.tanHalf);
  let pixAng = abs(dpdy(uv.y)) * 2.0 * params.tanHalf;
  let v = params.velocity;
  let strength = clamp(params.lens.z, 0.0, 1.0);
  let fwd = normalize(params.camFwd.xyz);
  let beta = ftlBeta * clamp(v, 0.0, 1.0) * strength;

  // Rest-frame direction + rest-frame pixel footprint + Doppler/beam.
  var rd = rd0;
  var sigmaMul = 1.0;
  var px = pixAng;
  var dop = 1.0;
  if (beta > 1e-4) {
    let gamma = 1.0 / sqrt(1.0 - beta * beta);
    // rd0 is the screen direction; the observed (physical) angle is its
    // screen angle divided by ftlMag.
    let cScr = clamp(dot(rd0, fwd), -1.0, 1.0);
    let mag = ftlMag(beta);
    let thObs = acos(cScr) / mag;
    let cObs = cos(thObs);
    dop = 1.0 / (gamma * (1.0 - beta * cObs));
    let cRest = clamp((cObs - beta) / (1.0 - beta * cObs), -1.0, 1.0);
    let perp = rd0 - fwd * cScr;
    let pl = length(perp);
    let sObs = sin(thObs);
    let sScr = sqrt(max(1.0 - cScr * cScr, 0.0));
    let sRest = sqrt(max(1.0 - cRest * cRest, 0.0));
    let dirP = select(vec3f(0.0), perp / max(pl, 1e-6), pl > 1e-5);
    rd = normalize(fwd * cRest + dirP * sRest);
    // Angular compression in the rest frame: one screen pixel covers
    // D^2 * sin(t') / sin(t) * sin(t') / (mag * sin(t'')) of the rest sky.
    let foot = clamp(dop * dop * sObs * sObs / (max(sRest, 1e-3) * mag * max(sScr, 1e-3)), 0.5, 6.0);
    px = pixAng * foot;
    sigmaMul = clamp(sqrt(foot), 1.0, 2.5);
  }
  let beam = ftlBeam(dop);
  let starFade = 1.0 - 0.82 * smoothstep(0.05, 0.55, v);
  var col = spaceColor +
    starfieldDoppler(rd, sigmaMul, px, skyTex, skySamp, dop, beam) * 0.7 * starFade;

  // The warp tunnel itself is generated in the moving frame from the
  // un-aberrated ray: it is the medium around the ship, not background light.
  let r = length(rd0.xy) / max(-rd0.z, 0.05);
  let ang = atan2(rd0.y, rd0.x + 1e-5);
  let u = 0.5 / (r + 0.04) + params.scroll;
  let n = fbmPerlin3d(vec3f(cos(ang) * 3.2, sin(ang) * 3.2, u * 0.8), 3, 2.0, 0.55);
  let streak = pow(clamp(0.5 + 0.9 * n, 0.0, 1.0), 3.0);
  let navy = vec3f(0.0048, 0.0212, 0.0887);
  let sky = vec3f(0.202, 0.521, 0.846);
  let tunnel = mix(navy, sky, streak) * smoothstep(0.05, 0.7, r) * pow(v, 1.5) * 0.22;
  col = col + tunnel + vec3f(0.35, 0.62, 0.95) * exp(-r * 7.0) * v * v * 0.22;
  return vec4f(col, 0.0);
}
