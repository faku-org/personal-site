# System map: real 3D world (v0.9.0)

Spec for issues #31 (real 3D plane), #32 (tile cut-offs and scale) and #33 (pull-back transition).
It replaces the v0.8.0 model, where bodies were placed in screen pixels (x, y, z ~ 0) and the
camera orbited that vertical sheet: turning the camera showed the sheet edge-on, every planet on
one line.

## 1. World

- Right-handed, **Y up**. The ecliptic is the plane `y = 0`. The Sun sits at the origin.
- One world unit `u`. Every real distance and radius goes through the same compression:

  ```ts
  export const MAP_SCALE_EXP = 1 / 3 // Faku: "1/3 de la escala real o un 70%". 0.7 makes every body a dot.
  const EARTH_KM = 6371
  const toU = (km: number) => (km / EARTH_KM) ** MAP_SCALE_EXP
  ```

- Real data (km), so nothing is placed by hand except the two symbols:

  | body    | radius km    | orbit km (around)                           | phase deg | resulting u (exp 1/3) |
  | ------- | ------------ | ------------------------------------------- | --------- | --------------------- |
  | sol     | 696000       | -                                           | -         | r 4.78                |
  | tierra  | 6371         | 149.6e6 (Sun)                               | 215       | r 1.00, d 28.6        |
  | luna    | 1737         | 384400 (Earth)                              | 250       | r 0.65, d 3.92        |
  | marte   | 3390         | 228.0e6 (Sun)                               | 250       | r 0.81, d 33.0        |
  | jupiter | 69911        | 778.5e6 (Sun)                               | 200       | r 2.22, d 49.6        |
  | saturno | 58232        | 1.4267e9 (Sun)                              | 232       | r 2.09, d 60.7        |
  | neptuno | 24622        | 4.4951e9 (Sun)                              | 196       | r 1.57, d 89.1        |
  | salto   | symbol 0.8 u | 49 AU = 7.375e9 (Sun)                       | 218       | d 105                 |
  | pulsar  | symbol 1.2 u | not orbiting: fixed point (-128, 30, -22) u | -         | off the plane         |

- Phases sit on the far half of each orbit (196-250 deg) so the default views show lit day sides.
  Salto is a probe at the Kuiper belt's outer edge; the pulsar is a fixed point just past it, above the plane.
- Position on an orbit of radius `d` around centre `c` with phase `θ`:
  `p = c + (d cos θ, 0, d sin θ)`. Luna's centre is Earth's position.
- Orbit types stay: 0 none (Sun, Pulsar), 1 solar orbit, 2 around Earth (Luna).

## 2. Camera

Orbit camera around a target on the ecliptic:

```ts
interface MapCamera { yaw: number; pitch: number; dist: number; target: [number, number, number] }
// target.y is always 0.
pos  = target + dist * (cos(pitch) sin(yaw), sin(pitch), cos(pitch) cos(yaw))
fwd  = normalize(target - pos)
right = normalize(cross(fwd, [0, 1, 0]))
up    = cross(right, fwd)
focal = (h / 2) / tan(fovY / 2)        // CSS px; fovY = 38 deg (portrait: keep horizontal fov >= 38 deg)
```

Projection of a world point `P` (CSS px, canvas-relative, y down):

```ts
v = P - pos
xv = dot(v, right)
yv = dot(v, up)
zv = dot(v, fwd)
x = w / 2 + (xv * focal) / zv
y = h / 2 - (yv * focal) / zv
rPx = (R * focal) / zv // apparent radius
fade = nearFade(zv, dist) * (zv > R * 1.2 + 0.05 ? 1 : 0) // smoothstep(0.3 * dist, 0.6 * dist, zv)
visible = fade > 0.5
```

- Displayed radius: `rShow = max(rPx, MIN_PX[id])`, `MIN_PX = { sol: 9, jupiter: 4.5, saturno: 4.5, pulsar: 6, salto: 6, default 3.5 }`.
  The renderer draws the real shader sphere at `rShow`, labels and hit-tests use `rShow`.
- Limits: `pitch` in [6 deg, 88 deg]; `yaw` wraps freely (no clamp); `dist` in [3, 2.2 * overview.dist];
  `|target.xz| <= 320`.
- Default view (`overviewCamera(w, h)`): landscape `yaw 0, pitch 30 deg`; portrait (w/h < 0.95)
  `yaw +90 deg, pitch 48 deg` (camera behind the Sun, route recedes upward). `target` = centre of the xz bounding box of all bodies;
  `dist` = smallest value (binary search in [10, 5000], 40 iterations) for which every body's
  projected disc plus its label (half width 32 px) fits inside the canvas with margins left/right 6 %, top 14 %,
  bottom 12 %. On resize, refit only while the user has not moved the camera.

## 3. Input (map mode)

- One pointer, left button: drag rotates. `yaw -= dx * 0.005`, `pitch += dy * 0.004` (clamped), with the
  existing inertia.
- Right or middle mouse button, or Shift + left drag: **pan with grab semantics**. Cast the cursor ray
  at the previous and current position onto `y = 0` (hits `H0`, `H1`); `target += H0 - H1`.
  Block the context menu on the canvas while in map mode.
- Wheel, `+`/`-`, pinch: **zoom toward the cursor** (pinch: centroid). With `k = newDist / dist` and
  `H` = cursor ray hit on `y = 0` (fallback: target): `target = H + (target - H) * k`, `dist *= k`.
  This keeps `H` fixed on screen.
- Two fingers: centroid motion pans (same grab rule), distance change zooms.
- Deep zoom into a body enters it (section 4).
- Portrait vertical pan (`mapPanY`, `panMin`, `pannable`) is removed: `panMin` is always 0.

## 4. Camera moves: pull-back, move-in, entry (#33, #35, #36, #37, #41)

Pure math in `scene/src/map-fly.ts`; the clock and the state in `scene/src/api/adapter-map-fly.ts`.
Three moves share one plan type: `{ from, to, dur, v0 }` (cameras, seconds, log-distance speed in 1/s).

**Close end of a move.** The camera that frames body `id` as a given screen disc
(`mapFramingCamera(yaw, pitch, id, disc, w, h)`) solves `target` (on `y = 0`) and `dist` so the body
projects to the same `x, y, r` (within 1 px). Its orientation is the far end's turned by
`FLY_YAW_OFFSET = +0.45`, `FLY_PITCH_OFFSET = -0.2` (pitch floored at `MAP_PITCH_MIN`), so the camera
arcs as it pulls away. The disc is the focus scene's: measured from the renderer when leaving a body,
`focusDisc(scene, w, h)` (default pose, no inset) when entering one.

**Far end.** `mapBodyView(id, overview)`: the overview orientation, `target` = the body's place on the
ecliptic, `dist = clamp(3 * gap2, 0.3 * overview.dist, 0.85 * overview.dist)` with `gap2` the distance
to the body's second-nearest neighbour (Luna counts only next to Earth). The map settles centred on the
last body (`mapHome`); the fitted overview only before the first body is framed (`visited`), or after a
resize that finds the camera unmoved.

**Curve** (`flyCameraAt(plan, u)`):

```ts
dur    = clamp(1.1 + 0.45 * |ln(to.dist / from.dist)|, 1.1, 3.2)          // s (flyDuration)
dist   = exp(cubic Hermite on ln(dist): speed v0 * dur at u = 0, 0 at u = 1)   // |speed| <= 2.8 * |dl|
k      = (dist - from.dist) / (to.dist - from.dist)       // target follows the distance, not the clock
target = mix(from.target, to.target, k)
yaw, pitch = mix(from, to, smoothstep(0.05, 0.95, u))
```

**Pull-back** (switch to map from a framed body: scroll-out past the limit, the Map button, Esc).
`from` = close end, `to` = `mapBodyView(body)`. `v0` is the speed of the scroll burst that triggered it
(`mapFlyV0`), 0 for the button. The move waits `PULL_HOLD_S = 0.15 s` on the close camera, and the focus
scene fades into the map over `MAP_FADE_S = 0.3 s` (other camera switches keep 0.6 s) with its view
(lens, inset) frozen at the switch: the body is the same size and place in both, so the hand-off reads
as one body. Map labels are hidden while `u < 0.65`. Map input during the fly ends it and keeps the
camera; wheel zoom-out is ignored during it so the scroll that started it does not cut it.
Reduced motion: no fly, the home view at once.

**Move-in** (a map click, a list pick or a deep zoom while in the map: travel mode `'fly'`). The plan
runs body -> current map camera and is played backwards (`reverse`), over `0.85 * flyDuration`, ending at
`IN_END_SPEED = 0.9` 1/s so the camera is still moving when the crossfade takes over. The trip lasts
`dur + FLY_FADE_LEAD_S (0.25 s)`; the last `FLY_FADE_S = 0.4 s` crossfade the map (`st.a = 'map'`) into
the body's scene, the camera holding the close end for the lead. At the end the camera mode leaves the map.
`TravelMode = 'ftl' | 'fly' | 'fade' | 'cut'`: without `opts.mode`, a trip from the map is a `fly`, an
arrival is `ftl`, anything else a `fade`; `fly` falls back to `fade` off the map or in reduced motion.

**FTL only from the menu.** The navigation menu (`menuTravel`) asks for `mode: 'ftl'`; map clicks, the
route list and deep zoom ask for nothing and get the move-in.

**Deep-zoom entry.** A zoom-in (wheel, `+`, pinch) that makes a body fill the view enters it like a
click, once per `ENTER_COOLDOWN_MS = 1500`. `mapZoomEnterBody(cam, w, h, anchor, skip)`: the largest
body whose apparent radius is at least `ENTER_FRAC = 0.2` of the canvas' short side and whose centre is
on the canvas (zoom-to-cursor pins the ecliptic point under the cursor, so the body drifts away from it
as it grows: the cursor is not required inside the disc; ties go to the body nearest the anchor).
`ENTER_FRAC` sits above what any pull-back or move-in view shows, so browsing never triggers it.

## 5. Body tiles (#32)

`renderer-map.ts` keeps one clipped viewport tile per body, sorted far to near by `zv`, with these changes:

- Per-body basis: `fwdB = normalize(P_b - pos)`, `rightB = normalize(cross(fwdB, [0,1,0]))`,
  `upB = cross(rightB, fwdB)`; the tile shader camera is `camPos = -fwdB * tileDist` with that basis.
  Light: `sunDir = normalize(sunPos - P_b)` in the same world frame.
- **Focus look.** The body a move leaves or enters (`MapRenderState.focus = { id, az, el, w }`) is viewed
  and lit like its focus scene: for `w` of the way, `fwdB` and `sunDir` slerp to the scene's view
  direction `sphericalDir(az, el)` (the scene's orbit pose: the live drifting default when entering, the
  pose it had when leaving) and its fixed Sun (`SUN_DIR`, Earth's `[1, 0.2, -0.5]`). Ring angle, opening,
  bands and moons then match the scene during the crossfade. `w = 1 - smoothstep(1.25, 3.2, camDist /
  closeDist)` (`flyFocusWeight`), so it holds through the crossfade and releases as the camera opens up.
- Tile half-size `pad * rShow` with pads covering what each shader draws: sol 4.0, tierra 1.7,
  planets 1.6, saturno 2.7 (rings), pulsar 9 (beams; map `beamLen` 7).
- **Radial fade from the unclipped geometry** instead of the rectangular fade on the clipped viewport
  (that fade is what showed the tile edges): pass `lens.z = pad * rShow / (vh / 2)` (outer radius in the
  shader's isotropic ndc units, centred on the body via `lens.xy`). In the layer branch of sun, earth,
  planets and pulsar WGSL: `d = length(ndcIso)`, `fade = 1 - smoothstep(0.72 * lens.z, lens.z, d)`.
  (earth.wgsl's `ndc` has no aspect factor: use `vec2f(ndc.x * aspect, ndc.y)`.)
- Skip bodies with `visible == false` or `fade < 0.01`. `lens.w` carries the near-camera fade as tile
  opacity; the shaders multiply `fade` by it when `lens.w > 0`. A body right next to the camera at the
  start of the pull-back (Earth beside the Sun) no longer draws a huge translucent disc.

## 6. Orbits

`orbits.wgsl` draws circles in the world: buffer per body `(cx, cy, cz, d)`, `(orbitType, θ, 0, 0)`;
params: `camPos, right, up, fwd, focal, w, h, time, selected, highlight, moon`. Each ribbon vertex is
projected with the formula in section 2; vertices with `zv < 0.5` collapse (degenerate). Params carry `dist`; the ribbon fades with the same
`smoothstep(0.3 * dist, 0.6 * dist, zv)` as the tiles. The trail
brightening behind the body keeps its current look (angle difference to θ).

## 7. Unchanged contracts

`MapLayout.bodies` keeps `{ id, x, y, r, orbit, rx, ry }` in canvas CSS px (projected, `r = rShow`), so
`mapHit`, `MapLabels`, `Halo` and `adapter-geometry` keep working. `mapUniform` packs the projected
layout for `map.wgsl` as before; `panSky` is 0.
