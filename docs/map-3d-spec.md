# System map: real 3D world (v0.9.0)

Spec for issues #31 (real 3D plane), #32 (tile cut-offs and scale) and #33 (pull-back transition).
It replaces the v0.8.0 model, where bodies were placed in screen pixels (x, y, z ~ 0) and the
camera orbited that vertical sheet: turning the camera showed the sheet edge-on, every planet on
one line.

## 1. World

- Right-handed, **Y up**. The ecliptic is the plane `y = 0`. The Sun sits at the origin.
- One world unit `u`. Real radii and distances go through two compressions (#56, Faku: "una escala mucho
  mas real de distancias y tamanos", after Mars sat a few Earth radii from Earth and the focused body
  lost the frame). Distances are far less compressed than sizes:

  ```ts
  export const MAP_SIZE_EXP = 0.42 // radii: Sun 7.2 u, Jupiter 2.7 u (real: 109, 11)
  export const MAP_DIST_EXP = 0.5 // orbits: Earth 153 u from the Sun (real: 23,000 radii)
  const EARTH_KM = 6371
  const toR = (km: number) => (km / EARTH_KM) ** MAP_SIZE_EXP
  const toD = (km: number) => (km / EARTH_KM) ** MAP_DIST_EXP
  ```

  A moon's radius is its real ratio to its parent (Luna 0.27 of Earth), and its orbit radius follows the
  distance law relative to the parent (`toD(384400)` = 7.8 u, 7.8 Earth radii), so a moon sits clearly
  away from its planet. Parked next to any body (4.2), every other planet is a dot (Mars from Earth:
  ~108 u away, under 10 px).

- Real data (km), so nothing is placed by hand except the two symbols:

  | body    | radius km    | orbit km (around)                              | phase deg | resulting u                     |
  | ------- | ------------ | ---------------------------------------------- | --------- | ------------------------------- |
  | sol     | 696000       | -                                              | -         | r 7.18                          |
  | tierra  | 6371         | 149.6e6 (Sun)                                  | 215       | r 1.00, d 153                   |
  | luna    | 1737         | 384400 (Earth)                                 | 250       | r 0.27 (real ratio), d 7.8      |
  | marte   | 3390         | 228.0e6 (Sun)                                  | 250       | r 0.77, d 189                   |
  | jupiter | 69911        | 778.5e6 (Sun)                                  | 200       | r 2.73, d 350                   |
  | saturno | 58232        | 1.4267e9 (Sun)                                 | 232       | r 2.53, d 473                   |
  | neptuno | 24622        | 4.4951e9 (Sun)                                 | 196       | r 1.76, d 840                   |
  | salto   | symbol 0.8 u | 49 AU = 7.375e9 (Sun)                          | 218       | d 1076                          |
  | pulsar  | symbol 1.2 u | not orbiting: fixed point (-1312, 307, -225) u | -         | off the plane, 1.24x past Salto |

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

- Displayed radius: `rShow = max(rPx, MIN_PX[id])`, `MIN_PX = { sol: 10, jupiter: 5.5, saturno: 5.5, pulsar: 7, salto: 7, default 4.5 }`.
  A body smaller than ~26 px also gets a soft finder glow in its own colour under its disc (`map.wgsl`, faded
  by the focus weight), so far bodies stay findable like a starmap marker. `MapLabels` keeps labels off each
  other and off neighbouring discs: under the body, else above, else hidden.
  The renderer draws the real shader sphere at `rShow`, labels and hit-tests use `rShow`.
- Limits: `pitch` in [6 deg, 88 deg]; `yaw` wraps freely (no clamp); `dist` in [1.2, 2.2 * overview.dist];
  `|target.xz| <= 3200`.
- Default view (`overviewCamera(w, h)`): landscape `yaw 0, pitch 30 deg`; portrait (w/h < 0.95)
  `yaw +90 deg, pitch 48 deg` (camera behind the Sun, route recedes upward). `target` = centre of the xz bounding box of all bodies;
  `dist` = smallest value (binary search in [10, 60000], 50 iterations) for which every body's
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

## 4. One world: body view and camera moves (#35, #36, #37, #41)

Faku (#35, third round): the pull-back "is a fade, not a 3D move"; reference: the galaxy map of
Mass Effect Andromeda. Cause: the body view (a focus scene: own camera, black starfield, fixed
`SUN_DIR`, moons in scene placement) and the map (galaxy sky, real Sun, orbits) were two worlds glued
by a crossfade. Decision (option A): **one world**. The body view is the map camera parked next to the
body; pull-back, move-in and body-to-body moves are one camera moving through one world. No crossfade
between body view and map, ever. The focus scenes (`drawScene`) stay only for bakes, posters, wiki
images and tests.

### 4.1 Render

- Every controller frame that is not FTL renders `st.a = 'map'`. `st.map.focus = { id, w }` names the
  focused body and its closeness weight `w` (4.3). FTL trips crossfade `map` (parked at A) -> `ftl` ->
  `map` (parked at B), as today.
- **Principal point.** The map camera gets an off-axis principal point `cx, cy` (CSS px). In body view
  it is the free-area centre of the panel inset, the same point and easing as the old view inset
  (`insetAt`, `adapter-geometry` free-area centre); in the map it is the canvas centre; in between it
  mixes by `w`. `projectWithView` (map.ts), `orbits.wgsl`, the galaxy ray in `map.wgsl` and tile
  placement all use `cx, cy` instead of `w/2, h/2`.
- **True-perspective tiles.** A tile's camera distance `D` is the real distance from the map camera to
  the body centre in body radii, `max(|cam.pos - P| / r_world, 1.05)`, not the fixed scene distance.
  `tanHalf` keeps its formula. A tile is then an exact perspective render at any distance, so moons and
  rings inside the planet shader sit where the world puts them.
- **Focus tile.** The focus body's tile:
  - covers the whole viewport once its padded square is larger than it (`x, y = 0`, `vw, vh = TW, TH`);
    any tile whose clipped rect equals the whole target gets `lens.z = 0` (no radial fade, the shaders
    have no rectangular edge fade any more), opacity 1;
  - uses the scene's quality settings (the values `renderer-update` passes for that scene), not the
    tile defaults `[3, 1, 0, 0]`;
  - Sun: also draws `sunLoops` and `sunParticles` (with `computeScene`'s sim) using the tile camera.
    Pulsar: also `pulsarLines`.
- The old focus pose blend (`focus.az/el` slerp of view and light toward the scene pose) is removed:
  every tile is seen from the map camera and lit by the real Sun (`-P / |P|`). Lighting art direction
  moves to the parked camera (4.2).
- Orbit lines are multiplied by `1 - w`, so a body's own orbit does not cross it close up. Map labels
  show only while `w < 0.35`.
- **Look.** Composite exposure, bloom, tonemap, saturation and veil mix `LOOK.map -> LOOK[focus]` by `w`
  (log-mix for exposure, like the scene crossfade). Each tile's radiance ratio is
  `LOOK[tile].exposure / E` with `E` the mixed composite exposure, and the galaxy sky is scaled by
  `LOOK.map.exposure / E` (add a `skyGain` uniform to `map.wgsl` if it has none), so every body keeps
  its own exposure and the sky its map brightness. Sun glare/veil: `glareFor('map')` projects the Sun
  through the map camera when it is in front of it.

### 4.2 Parked camera (body view)

The body view is a map camera `{ yaw, pitch, dist, target }`, `target` = the body's world position.
The map distance clamps (`MAP_DIST_MIN`, `clampMapCamera`) do not apply to parked cameras or flights.

- **Distance**: same on-screen size as the old scene, silhouette-exact. `rPx` in `map.ts` is the exact
  silhouette radius `R f / sqrt(zv^2 - R^2)` (not `R f / zv`), and `parkDist` (`map-park.ts`) solves
  `D = sqrt(1 + k^2 (Ds^2 - 1))`, `k = mapFocal / ((h / 2) / (tanOf(fov) * fit))`, `Ds` = the scene's
  distance in radii (planets `PLANET_DIST[body]`, Earth `EARTH_DIST`, Sun `SUN.dist`, pulsar
  `PULSAR.dist`), `fit` = the panel's zoom-out of the old view. `dist = D * r_world(id)`. The simple
  `sceneDist * tan / tan` ratio missed by 2-4 %. Salto (no scene radius) is parked at a fixed 12 radii.
- **Orientation**: the old scene's lighting phase, rebuilt against the real Sun. `sphericalDir` and the
  map's `[cos p sin y, sin p, cos p cos y]` share a convention (camera direction from the target).
  For a body at `P`, with the old default view `v_s = sphericalDir(az_s, el_s)` and the old light `L_s`
  (`SUN_DIR`, Earth `EARTH_SUN`):
  `yaw = azimuth(-P) + (az_s - azimuth(L_s))`, `pitch = clamp(el_s, -80 deg, 80 deg)` (the scenes' own
  orbit limit, not `[MAP_PITCH_MIN, MAP_PITCH_MAX]`), where `azimuth(v) = atan2(v.x, v.z)`. The pose
  `(az_s, el_s, dist_s)` is the old scene's (`parkPoseOf`: approach, user orbit or idle drift), so the
  drift stays the scene's. Sun, pulsar and salto (no phase): `yaw = parkYaw + az_s`, `pitch = 10 deg +
  el_s`, where `parkYaw` (adapter state) is the map yaw at the start of the move.
- **Input in body view**: drag orbits yaw/pitch around the body with the scene's inertia; wheel and
  pinch dolly inside the existing `zoomBounds` (the scene's orbit distance limits), then the pull-back
  limit (`overZoom`, as today).
- **Inset**: the panel moves the principal point (4.1), never the target.

### 4.3 Moves

All moves are FlyPlans on the map camera (`flyCameraAt`: Hermite on log-distance, target following the
distance fraction, yaw by the shortest arc and pitch by `smoothstep(0.05, 0.95, u)`), with
`flyDuration` as before. `camFade` is used only for FTL.

- **Pull-back** (scroll-out past the limit, Map button, Esc): `from` = the parked camera exactly as
  drawn on that frame (drift and dolly included), `to` = `mapBodyView(body)`. Starts at once: no hold,
  no fade. `v0` = the scroll burst's speed (0 for the button), so a scroll keeps moving. The close-end
  offsets `FLY_YAW_OFFSET` / `FLY_PITCH_OFFSET` and `mapFramingCamera` are no longer used.
- **Move-in** (map click, list pick, deep zoom while in the map): `from` = current map camera, `to` =
  `parked(body)`, played forward, ending at speed 0 on the parked camera; then `cameraMode = 'focus'`.
  Nothing changes on screen at the switch.
- **Body to body** (route list or `setBody` while in body view; trip mode `'fly'`): two legs, A ->
  `bridge` -> `parked(B)`. `bridge`: target the midpoint of A and B on the ecliptic, the overview
  orientation, `dist = max(1.4 * |PA - PB|, 0.04 * overview.dist)`. Each leg has its own `flyDuration`;
  leg 1 ends at speed 0 (a short settle, as in the reference).
- **Timing at the v0.11 scale.** The world is ~100x deeper than at 1/3, so a move covers up to 6 e-folds of
  distance: `flyDuration = clamp(1.1 + 0.3 * |ln(d1 / d0)|, 1.1, 2.8)` s per leg (a body-to-body hop is two legs,
  <= 5.6 s). The neighbourhood view a pull-back ends in is `3 x` the second-nearest body's distance,
  bounded to `[0.12, 0.85] x overview.dist` (it was 0.3 floor; at the new scale that showed the whole system).
- **Focus weight**: `w = 1 - smoothstep(1.5, 6, cam.dist / dist_park(focus))`. Focus is the parked
  body, the body a move leaves or enters; it clears when a pull-back ends.
- **Deep-zoom entry** keeps `mapZoomEnterBody` and `ENTER_FRAC`; it starts a move-in from wherever the
  camera is.
- **FTL** only from the navigation menu (`menuTravel`, `mode: 'ftl'`). Its frames render `map(A)` ->
  `ftl` -> `map(B)`; `Trip.fromMap` keeps the map camera and focus captured at trip start so phase 1
  does not follow the live camera.
- Trips that used to be a fade (`skipTravel`, forced `'fade'`) are `'fly'` moves; only reduced motion
  keeps `'fade'` (an instant camera set). A body-to-body `'fly'` from body view is the two-leg bridge;
  from the map it is one move-in.
- **Reduced motion**: every move is an instant camera set, no flight.

### 4.3b Moons (#55)

- Jupiter's four moons are drawn by the planet shader (`planets.wgsl`, mirrored in `renderer-planets.ts`):
  radii 0.042, 0.036, 0.060, 0.055 Jupiter radii (about 1.6x the real ratios; they were 0.10-0.16), orbits
  unchanged (1.75-2.85), periods 140, 230, 370 and 600 s (real ratio 1 : 2 : 4 : 9.4; they were 11-32 s).
- Moons are lit spheres from every angle: Sun light with the crisp terminator, Jupiter-shine, and
  `MOON_AMBIENT = 0.14` (about 7 % of the day side) so the night side keeps its texture instead of going
  to void (#38). They never vanish edge-on because the tile pad now covers their orbits (section 5).
- Luna (world body) is 0.27 of Earth and 7.8 u away; its orbit phase is fixed, it does not move.

### 4.4 Contract

`cameraMode` stays `'focus' | 'map'` for the host. In body view `bodyScreen()` / `bodyScreenCircle()`
and `pick` use the map projection of the focus body (with `cx, cy`). Lost in body view, accepted: the
per-ray lensing of the background (pulsar Einstein ring, limb refraction over the sky) and the Earth
sunset test camera; both remain in the focus scenes used for bakes.

### 4.5 Tests (map.test.ts)

- Parked camera: the body's projected radius matches the old scene's within 2 % (1280x800, 390x844).
- Pull-back frame 0 equals the parked camera; move-in last frame equals the parked camera.
- Tile `D` equals the true distance in body radii.
- Bridge leg: target and distance continuous across the leg boundary.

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
  planets 1.6, saturno 2.7 (rings), jupiter 4.0 (its moons orbit at up to 2.85 radii: with the old 1.6 the
  tile's radial fade removed them, which is why they vanished when the planet was seen from the side),
  pulsar 9 (beams; map `beamLen` 7).
- **Tile distance cap.** A tile's camera `D` is the true distance in radii up to `TILE_D_MAX = 90`; beyond it
  the world is thousands of radii deep and the ray-sphere test (`D^2` against a unit radius) loses the
  sphere to f32 cancellation. The silhouette is pinned to the screen radius, so the cap changes nothing
  visible. Orbit ribbons project relative to the camera (error ~2e-4 u at 2000 u: 0.04 px at a close park);
  tiles have no depth buffer (sorted far to near), so there is no z-fighting at any scale.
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
