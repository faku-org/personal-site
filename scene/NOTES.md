# sun-ftl-spike (throwaway)

- `bun run dev` / `bun run build && bunx vite preview --port 4173` to view; needs a WebGPU browser (Edge/Chrome).
- `bun bake.ts [w h]` renders posters/{sol,pulsar,tierra,ftl,exit}.{webp,png} on Dawn (vgpu/node) with the same WGSL + src/renderer.ts.
  Env: `ONLY=sol,pulsar` subset, `TAG=-x` filename suffix, `TM=0|1` force AgX/ACES, `SOL_T`/`PUL_T`/`EARTH_T` times.
- `bun measure.ts [uncapped]` drives headed Edge (Playwright) against the preview server, writes shots/v2/ and prints fps + GPU ms (timestamp-query).
- vgpu pinned at 0.6.0 (@vgpu/wgsl 0.6.0). Earth textures: see ASSETS.md.

## Pipeline (src/renderer.ts)

scene(s) rgba16float HDR (alpha legacy, ignored) -> [crossfade] -> haze (FTL exit burst + reserved warp-bubble slot; NO atmosphere/gravity resampling)
-> bloom: N-level (`bloomMips`, 5-8; 7 at Alta) 13-tap downsample (Karis on level 0) + 3x3 tent upsample, energy-conserving mix
-> composite: lens veil + 6-spike starburst, exposure (+ eye adaptation), AgX / ACES fitted (blended per scene), dither
-> [optional] FXAA 3.11-style post pass on the display-encoded LDR frame (`fxaa.wgsl`, `RenderConfig.fxaa`, on at Media and above; composite writes `ldr` then FXAA resolves to the output).
Per-scene look lives in `LOOK` (renderer.ts). Blackbody fit in common.wgsl (`blackbody`, `blackbodyWB`), mirrored in JS (`blackbodyRGB`).

## Antialiasing, moon shadows & body screen rect

- Analytic pixel-footprint coverage (1 px signed distance, `pixAng`, no fixed smoothstep widths):
  - sphere limbs of every planet, the Galilean moons, Earth (each foreground hit vs miss path blended by pixel coverage), the Sun (`sqrt(dist^2-rho^2)` limb gradient) and the pulsar (apparent photosphere radius `robs`).
  - Saturn ring inner/outer edges (exact `fwidth/du/dv` footprint, mip LOD via `textureSampleGrad`), ring shadow on the planet (footprint-filtered radial lookup + edge coverage), planet shadow on rings (extended-Sun disc overlap, broadened by ring-plane pixel footprint).
  - pulsar field lines (ribbon edge coverage from interpolated `wpx`), pulsar disk occlusion edge (analytic coverage of the geometric star limb), FTL streak/dot capsules (analytical SDF coverage in pixels, round dots at rest).
  - starfield: each star is integrated over the pixel box (`gaussBox` + `erfApprox` in common.wgsl), conserving flux and killing sub-pixel sparkle/crawl. `starfield(dir, sigmaMul, px)` takes the angular pixel footprint.
  - FXAA 3.11-style post pass (`fxaa.wgsl`): luma gradient along edge, 4 bilinear taps, threshold ~0.0312. Toggle `RenderConfig.fxaa` (Baja off, Media+ on); costs ~0.01 ms at 720p.
- Galilean moon shadows (`planets.wgsl`): circle-circle disc overlap (`discOverlap`) of the Sun's disc (angular radius 0.05 deg at Jupiter, 0.027 deg at Saturn) by the occluder's disc, with pixel-footprint broadening so the sub-pixel physical penumbra blends over ~1 px:
  - moon shadows on Jupiter's cloud tops (`moonShadowOnPlanet`, all four moons multiply),
  - Jupiter's shadow on each moon (eclipses) and moon-on-moon shadows (`moonShadowOnMoon`),
  - the moons orbit in one world-frame plane tilted 15 deg toward the Sun (`MOON_PLANE_TILT`, `MOON_PHASE0 = 2.64`) and are no longer spun with the planet's surface rotation; this guarantees all four moons can transit Jupiter's disc.
- `getBodyScreen(): { x, y, r } | null` on the renderer's public object, updated every frame: framed body centre and radius in CSS pixels relative to the canvas, from the exact perspective silhouette conic of the shader sphere (Saturn = planet radius, no rings; Earth is off-axis so its projected silhouette is a slight ellipse: we return the ellipse centre and mean semi-axis radius, residual ±2.4 px). Null during FTL / transitions / when no body is framed (`ftl`). Also exposed for tests as `window.__spike.bodyScreen()`.
- Test hook `window.__spike.transit(moonIndex 0..3 | null)`: freezes time and camera on a transit where that moon's shadow is centred and isolated on Jupiter's disc; `null` restores the live loop.

### Measured GPU ms after AA + FXAA + shadows (Edge, RTX 5070, 1280x720, tier Alta)

| frame         | sol  | pulsar | tierra | luna | marte | jupiter | saturno | neptuno | ftl  |
| ------------- | ---- | ------ | ------ | ---- | ----- | ------- | ------- | ------- | ---- |
| before (HEAD) | 1.39 | 0.57   | 0.34   | 0.27 | 0.39  | 0.36    | 0.31    | 0.40    | 0.33 |
| after         | 1.53 | 0.67   | 0.42   | 0.38 | 0.49  | 0.48    | 0.42    | 0.50    | 0.47 |

(All under 2 ms; FXAA itself ~0.01 ms.)

## Art-direction choices worth knowing

- Sun colour: temperatures are multiplied by `GRADE = 0.6` before the blackbody lookup (sun.wgsl, sunsim.wgsl). Physically a
  5800 K disc is near-white; the grade gives the filtered SDO-like gold/orange while keeping relative contrasts (spots, limb).
- Pulsar: Universe-Sandbox-like look (bubbly Voronoi cells with relief, crisp white rim, wide lavender veil). HUD slider sets
  its temperature (3000-60000 K); preset button = 54000 K. The blackbody fit saturates above 40000 K.
- Plasma in front of the solar disc is dimmed to 12% (seen against the photosphere it is mostly absorption).
- Test hooks on `window.__spike`: setScene, jump, stats (fps, gpuMs, spans), setVelocity, setTime, setStarK, freezeTransition(u),
  `sunset(body | null, offDeg?)`: camera with the Sun right behind the limb of tierra/marte/jupiter/saturno/neptuno (`offDeg` = how far
  inside the geometric limb the Sun centre sits; defaults in `SUNSET_OFF_DEG`, renderer.ts), `null` restores.

## Settings (src/settings, src/ui/settings-panel.ts)

Framework-free so it ports to the Astro/React site: `schema.ts` (types, defaults, tier table), `store.ts` (one versioned
localStorage key `sun-ftl:settings:v1`, migration of unknown/older shapes incl. the flat v0 key, subscribe/notify, live
`prefers-reduced-motion`), `apply.ts` (settings + system prefs + tier -> `Resolved`/`RenderConfig`, adapter -> initial tier),
`auto.ts` (pure auto-quality state machine). The renderer only reads `RenderConfig` (`createRenderer(..., {config})`,
`renderer.setConfig(cfg)` live). `ui/settings-panel.ts` is the DOM dialog (explicit dialog semantics, focus trap, Esc, inert HUD).
`?debug` shows the debug group (pulsar temperature + R136a1 preset, exposure EV) and the FPS / GPU ms readout in the HUD.
Test hooks: `window.__spike.{store, resolved(), autoState(), initialTier()}`. Tests: `bun test` (tests/), UI check: `bun check-settings.ts`.

Overrides: Resplandor / Distorsión de calor / Partículas are `null` = follow the tier; moving them stores an override.
Restablecer clears everything. Particles off = no sun arcs/CME; FTL stars drop to 15 %. Haze off zeroes the per-ray lensing/refraction (`cfg.hazeStrength` is the global multiplier passed to the planet, earth and pulsar shaders; 0 = none).
The haze pass itself only carries the FTL exit burst, so it still runs. Resplandor scales the bloom mix and the veiling glare/starburst;
at 0 % the bloom pyramid is skipped entirely. Fewer particles keep the same energy: per-particle brightness x(1/scale), size x(1/scale)^0.25
(applied in sunsim.wgsl `gains`). Particle/FTL buffers are allocated once for x1.5; DPR change recreates the surface; only a
bloom depth change reallocates targets.

### Quality tiers

|                                        | Baja                 | Media                  | Alta                    | Ultra                   |
| -------------------------------------- | -------------------- | ---------------------- | ----------------------- | ----------------------- |
| DPR cap                                | 1                    | 1.5                    | 2                       | 2                       |
| Bloom mips                             | 5                    | 6                      | 7                       | 8                       |
| Resplandor (default)                   | 100 %                | 100 %                  | 100 %                   | 100 %                   |
| Distorsión de calor                    | off                  | on                     | on                      | on                      |
| Partículas                             | on                   | on                     | on                      | on                      |
| Particle scale (arcs/CME/FTL)          | x0.25                | x0.5                   | x1                      | x1.5                    |
| Arcs per loop x34 / CME / FTL stars    | 600 / 10 000 / 2 500 | 1 200 / 20 000 / 5 000 | 2 400 / 40 000 / 10 000 | 3 600 / 60 000 / 15 000 |
| Corona raymarch steps                  | 8                    | 11                     | 14                      | 20                      |
| Atmosphere view x sun steps            | 8 x 3                | 12 x 4                 | 16 x 6                  | 24 x 8                  |
| Relative cost (auto headroom estimate) | 0.25                 | 0.5                    | 1                       | 1.4                     |

Alta is the art-directed look and what `bun bake.ts` uses (bake output is pixel-identical to the pre-settings posters).
Automática: initial tier from the adapter (`pickInitialTier`: discrete NVIDIA/AMD/Apple desktop -> Alta, Intel iGPU -> Media,
Intel Arc -> Alta, mobile GPU / touch -> Baja, fallback adapter -> Baja; never Ultra). Then (`auto.ts`): down one tier when the
rolling frame time stays > 18 ms for 3 s; up one tier (never above the initial pick) after 20 s without changes when the
_predicted_ GPU time of the next tier (measured gpuMs x cost ratio) stays < 11 ms for 8 s; without timestamp-query only a blind retry
after 60 s. A 1.5 s settle window follows every change, and an upgrade that gets reverted lowers the ceiling for the session
(no oscillation).

### Measured GPU ms (Edge, RTX 5070, 1280x720 viewport, timestamp-query)

| tier  | sol  | pulsar | tierra | ftl  |     | sol @DSF2 | pulsar | tierra | ftl  | canvas @DSF2 |
| ----- | ---- | ------ | ------ | ---- | --- | --------- | ------ | ------ | ---- | ------------ |
| baja  | 0.92 | 0.55   | 0.47   | 0.38 |     | 0.95      | 0.56   | 0.47   | 0.38 | 1280x720     |
| media | 1.21 | 0.59   | 0.49   | 0.43 |     | 2.89      | 1.29   | 1.06   | 0.82 | 1920x1080    |
| alta  | 1.42 | 0.60   | 0.52   | 0.42 |     | 7.31      | 2.26   | 1.94   | 1.47 | 2560x1440    |
| ultra | 1.88 | 0.60   | 0.58   | 0.44 |     | 11.76     | 2.69   | 2.52   | 1.49 | 2560x1440    |

(`bun check-settings.ts`; pulsar has fixed 40 raymarch steps and no tier-scaled work except DPR/bloom/glare.)

## Planets: surface, flow and atmosphere (planets.wgsl / earth.wgsl)

- Maps (assets/planets/, loaded in main.ts and bake.ts, slots in `PLANET_FILES`): colour = sRGB, height/clouds linear,
  CPU mip chain, sampled with `textureSampleGrad`. Footprints are analytic (`pixAng * dist / mu / radius`, `footprint()`),
  never dpdx of atan2 longitude -> no seam line. Europa/Callisto maps are greyscale and tinted in `moonAlbedo`.
- Lighting: Luna/moons = Lommel-Seeliger/Lambert blend (`LS_BLEND`) + crisp geometric terminator; Luna/Marte normals from
  height maps (`RELIEF_*`); gas giants = Lambert + Minnaert (`MINNAERT_*`). Per-body albedo gains `GAIN_*` at the top.
- Flow (gas giants, Earth clouds): two samples half a period apart (`FLOW_T`, triangle-weight crossfade) advected by a
  zonal wind profile `windU(body, lat)` x `WIND_*`; plus a divergence-free curl displacement (`TURB_*`, boosted by
  `TURB_EDGE_GAIN` x |d lum/d lat|). Jupiter: swirl around the Great Red Spot (`GRS_UV`, `GRS_R`, `GRS_SPIN`).
  Earth: `CLOUD_FLOW_T`, `CLOUD_WIND`, `CLOUD_TURB`, cloud shadows sampled along the sun direction.
- Atmosphere (Marte + gas giants): physically based single scattering, same raymarch as earth.wgsl but per body
  (`atmoParams(body)` in planets.wgsl: shell top, Rayleigh/Mie/absorption scale heights + spectral betas, spectral
  Mie g, inscatter gain). One continuous march across the limb: aerial perspective over the disc, glow outside it,
  forward-scattering crescent sunward. Surface sunlight is multiplied by the sun-path transmittance, so terminators
  soften/redden (Júpiter/Saturno warm haze, Neptuno deep blue via Rayleigh + methane red absorption, Marte butterscotch
  terminator) from the optical depth, not a smoothstep. Airless bodies (Luna, Galilean moons) skip the march entirely.
  Steps from `RenderConfig` (`atmoViewSteps` x `atmoLightSteps`, `quality.xy`). Saturn ring points get their own sun-path
  transmittance on top of the geometric planet shadow. The scene alpha written here is legacy (ignored downstream).
  - Tuning rules (v3, against Voyager/Cassini/MRO): both the sun-path and the view transmittance on the lit disc are
    divided by `zenithT(ap)` (two vertical columns, airmass 2) and clamped to 1, so the lit disc keeps the brightness and
    saturation of the maps and only slant paths (twilight below mu ~ 0.5, the limb) pay extinction. Twilight width is set by
    the zenith optical depths: half of v2 (betas x scale heights). Crescent thickness = scale heights, brightness = `gain`
    and forward lobe `g` (Júpiter/Saturno g 0.86, gain 13: thin bright rim; Marte g ~0.66 spectral, whitish-blue rim).
  - Marte: shell only 4 % thick (`hR` 0.0035 ~ real 11 km / 3390 km): crisp limb with a thin bluish haze line, almost no
    aerial perspective on the disc, disc keeps its saturation.
- Haze / lensing (v3): NO screen-space resample of the frame (it bent foreground geometry, e.g. the pulsar field lines,
  and doubled per-ray lensing). Everything bends `rd` before sampling the background (stars, Sun disc, glare):
  - Pulsar: only pulsar.wgsl / pulsarlines.wgsl, thetaE^2/theta deflection (`thetaE` = 0.06 x sqrt(`cfg.hazeStrength`)); the
    Beloborodov surface mapping is unchanged. No Einstein-ring gaussian.
  - Planets with gas + Earth: `limbRefract(ro, rd, K, H, strength, time)` in common.wgsl. A ray that misses the body but
    crosses the shell is bent toward the centre by `delta = K exp(-h/H)` (h = altitude of closest approach, H = Rayleigh
    scale height); the returned direction is the true source direction, used only for `starfield` and the Sun.
    Earth K = 1.1 deg (`REFR_K`), others = 1.1 deg x surface density rel. to Earth (`refrK`: Marte 0.02, Júpiter 0.15,
    Saturno 0.18, Neptuno 0.40) x `REFR_ART` = 5 (the scene's Sun disc is ~35x its real size at those planets, so the physical
    angle would never visibly flatten it). The setting Sun is flattened (bottom lifted more than top) by this alone.
  - Scintillation: below ~1-2 H, delta gets +-35 % time-varying noise whose cells are ~6x longer along the limb than across
    it (layers parallel to the limb, never radial streaks). Subtle: the whole layer is ~2 px thick at 720p on Earth.
  - haze.wgsl keeps the FTL exit burst and a reserved, unimplemented warp-bubble slot (`warpC`/`warpP`, `warpUv`).
  - `cfg.hazeStrength` multiplies all of it (0 = none): `params.refr` (planets), `quality.z` (Earth), `thetaE` (pulsar).
- Saturn rings: radial lookup in saturno_rings.png (`RING_IN` 1.2362 .. `RING_OUT` 2.3267), slant optical depth, lit
  face (Lommel-Seeliger), unlit face (warm transmission), planet shadow on rings, ring shadow on the planet.
- Posters: `PLANET_T` = 30 s (phase angle ~63 deg); Saturno 116 s (camera above the ring plane, lit face).
  Env: LUNA_T, MARTE_T, JUPITER_T, SATURNO_T, NEPTUNO_T, EARTH_T; CAM_T freezes camera + spin to isolate the flow.
  Jupiter has a spin phase `PLANET_SPIN0` so the GRS faces the camera at 30 s; Saturn camera distance 7.2.

## v0.5.0: system map, plasma loops, Earth from Luna, calm approach

- **System map** (`map.wgsl` + `scene/src/map.ts`): screen-space map rendered in the `map` scene. `layoutMap(w,h)`
  places the Sun on the right and the stops in route order toward the left on a gentle wave (portrait: diagonal);
  each body is packed into an 18 x vec4f storage buffer (position/radius/index, orbit/rx/ry/0) in isotropic NDC.
  Orbit arcs are ellipses through each body centered on the Sun (Luna an ellipse around Earth), so the layout
  drives shader discs, orbit lines, selection rings, hit-testing (`pick` in `map` mode, reach max(r*1.18, 20 px))
  and the DOM labels (`MapLabels.tsx` reading `bodyScreenCircle`). Bodies shade with the live planet/Earth/moon/Ring
  textures; Salto is a twinkling probe diamond and Pulsar a pulsing additive core with beams. Map mode blocks
  orbit input and the arrival approach; leaving the map for a stop switches to `focus`.
- **Calm arrival** (`camera.ts` `ORBIT_PATH`): short side approach (max ~32 deg azimuth, distance 2.45 -> 1) instead
  of a full swing around the body. `PLANET_DIST[0]` = 4.8 so Earth fits in Luna's framing.
- **Plasma loops** (`sunloops.wgsl`): one camera-facing ribbon per loop x 3 twisted strands (84 segments), closed
  form slerp curve + `h * sin(pi s)^0.9`, smooth cross-ribbon profile, continuous noise/flow bands, hot footpoint
  ribbons, sphere occlusion and flare bend/expansion. The particle buffer now only carries the CME
  (`loopParticles = 0`, `count = cmeCount`).
- **Earth from the Moon** (`planets.wgsl` `earthFromMoon`, body 0): texture-lit sphere (day/ocean/clouds) anchored
  to the camera basis (`EARTH_CAM` = upper right of the lunar framing) so it stays fully visible while the camera
  orbits; distance 25, radius 1.1. `planetsFx` and `mapFx` now rebind `dayTex`/`oceanTex`/`cloudsTex` (and map
  planet textures/sky) whenever those placeholder textures are replaced.
- **Moons** (Jupiter): faster Galilean orbits (`MOON_SPD` x~1.6) and limb darkening on moon shading for a clearer
  terminator and more frequent transits from the default view.
- **Wiki / light route** (`src/wiki/*`): static `/wiki/<stop>` pages sharing the stops, projects and orgs data;
  planet photos in `public/wiki/`.

## v0.5.x: system map in 3D (light, scale, depth)

- **View model** (`map.wgsl`): the map is a view looking down on the ecliptic at the elevation the orbit
  ellipses imply (`sin e = ry / rx`; landscape `k` 0.3 ~ 17 deg, portrait 0.8 ~ 53 deg). Every planet is lit from
  the Sun's real 3D direction for its orbit phase (`sunLight`): far half of the orbit (above the Sun's centre on
  screen) shows the day side, near half is backlit. Night side ambient 0.012; atmosphere rims only on the lit limb;
  light falls off gently with orbit size. Poles tip toward the viewer by `e` + axial tilt (`poleRoll`), Saturn's
  equator is its ring plane, ring opening `e + 0.2` (landscape) / `e - 0.45` (portrait, its season), and Saturn and
  its ring shadow each other (ray vs sphere / ring plane).
- **Scale** (`map.ts`): the Sun is a giant past the right edge (landscape r = 0.34 H, portrait 0.95 W);
  Jupiter = Sun / 9.96 and Saturn = 0.83 Jupiter (true); Neptune, Earth, Mars, Luna compressed as
  `(R / R_J)^0.4`, min 5 px. Salto and the pulsar are symbols sized from the canvas.
- **Depth**: orbit arcs' near halves are drawn over the Sun's disc, far halves hidden behind it; Luna's orbit
  crosses in front of Earth. Orbit lines are a faint ring plus a trail behind each body.
- **Buffer**: per body (x, y, r, index), (orbit, rx, ry, 0); the Sun's last float is the pan. The body lies on
  its ellipse by construction.
- **Cost**: the layout and its buffer are cached per canvas size (uploaded on resize only); labels are placed on
  resize, not per frame; Saturn's ring is sampled only inside its bounding circle. Map pass ~0.44 ms at
  1440 x 900 on the dev GPU (same as before the 3D lighting). `hitTest` / `setHighlight` drive the hover ring
  (pointer over a body or a route stop hovered / keyboard-focused).
- **Portrait pan**: the portrait world is 1.65 x the canvas height (`TALL_WORLD`); the visitor drags it
  vertically (pointer drag with inertia, wheel), the sky follows at a third of the speed (parallax) and the labels
  follow on `map-pan` events. A drag never picks; a tap does. Entering the map or focusing a route stop scrolls
  that body into the band between the top bar and the route strip (`revealOnMap`). Landscape does not pan.
- **Luna near Earth only**: Luna's disc, orbit, ring, label and hit target show only when Earth or Luna is
  hovered / focused or is the current stop (`params.moon`, eased in the loop; `data-far` on the label).

## v0.6.0: first load, map scale, zoom-out to map

- **First load**: `prewarm(out, first)` waits only for the core passes plus the scenes in `first` (the framed
  scene, and FTL + the destination when an arrival is pending); every other pipeline (now including `mapFx` and
  `sunLoops`, which were never prewarmed) compiles in the background. Texture decode, packing and mip chains run
  in a worker (`api/textures.worker.ts`, pure helpers in `texpack.ts`) and come back as transferable levels; Earth
  and the map's planets go first, then `loaded:textures`. The adapter emits `loaded:frame` after the first painted
  frame; the shell keeps the intro's opaque sky until then. Measured (prod build, headless Edge, cold): FCP
  0.45 to 0.7 s, map ready behind the intro 2.5 to 3.9 s, no long task over 100 ms.
- **First-visit arrival** ends on the map (FTL crossfades into `map`), not on the Sun scene with a hard cut.
- **Camera crossfade** (`CAM_FADE_S` 0.6 s): map ⇄ focus switches crossfade both framings; off under reduced motion.
- **Zoom out to map**: wheel/pinch past the far zoom limit accumulates `ln(factor)`; over `ZOOM_OUT_TO_MAP` (0.45,
  about 12 wheel notches from a planet's rest distance) the camera returns to the map. The push resets after
  700 ms idle.
- **Map sky lens**: the map's starfield ray uses `params.pad0` as the tangent of the half-height (0.5 to 1 from
  the aspect) and the true pixel footprint, so the Milky Way reads at the scenes' scale and picks the right mip.
- **Map scale** (`map.ts`): the Sun and Jupiter each have their own size in `SunSpec` (Sun about 5.3 Jupiters).
  Landscape scales by `min(H, W / 1.55)` so a 4:3 or square screen shrinks the system instead of crowding it, and
  the stops are spaced so Saturn's ring keeps clear of Neptune and Jupiter (edge gap at 1024 x 768: 83 px, was 59;
  at 900 x 900: 78 px, was 37).
