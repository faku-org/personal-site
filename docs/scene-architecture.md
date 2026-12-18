# Scene architecture

How the WebGPU scene (`scene/`, vgpu 0.6.0 + WGSL) becomes the site's background and navigation, inside the current
Vite + React 19 app. Decisions, not options. Status on 2026-12-18 (v0.2.3): the API boundary, an adapter over the
current renderer and the React shell exist; everything that needs one solar-system scene is still renderer work.

## 1. Where it stands

| Piece                                             | State                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Renderer (`scene/src/renderer.ts`)                | One full-screen body per frame, crossfade between two, FTL tunnel, bloom, lens pass, tiers |
| Debug page (`scene/index.html`, `main.ts`, `ui/`) | Kept as is: standalone harness with the old HUD, `?debug`, `window.__spike`                |
| API (`scene/src/api/`)                            | `SceneController` contract + adapter over the current renderer (stubs listed below)        |
| Site shell (`src/space/`)                         | Full-screen canvas, route legend, stop panel + halo, travel overlay, Ajustes (autosave)    |
| Content (`src/space/stops.ts`)                    | Nine stops, project mapping from `feat/astro-base`, travel stories                         |
| Timeline and blog                                 | Routed at `/timeline` and `/blog`, unchanged, scene paused there                           |

## 2. One solar-system scene

Recommendation: keep the shading the renderer already has and change what it draws, not how it shades.

- **Bodies as instances in one world.** Every body (Sun, planets, Moon, Galilean moons, pulsar) is an entry in a body
  table: position, radius, spin, tilt, kind, texture slots, atmosphere params (already per body in `atmoParams`). Each
  body renders as a screen-space impostor quad (bounding square of its projected sphere) whose fragment shader runs
  the existing analytic ray-sphere shading (`planets.wgsl`, `earth.wgsl`, `sun.wgsl`, `pulsar.wgsl`) with that body's
  uniforms. The ray-sphere `t` writes `frag_depth`, so overlapping bodies sort correctly without meshes.
- **Schematic scale.** Distances compressed (log of the real semi-major axis), radii exaggerated for the map and real
  ratios kept only within a body's own system (Saturn vs rings, Jupiter vs moons). The pulsar sits outside the system
  as the last stop, the FTL "Salto" is a place in deep space, not a body.
- **LOD by screen radius.** Above ~48 px: full shading. 6-48 px: same shader at the lowest atmosphere steps and no
  flow. Under 6 px: a point sprite with the body's mean albedo and phase. The Sun under ~64 px skips the corona
  raymarch and the particle sims: disc + the composite starburst carry it (bloom is already there).
- **Camera rig with three modes** (contract `CameraMode`):
  - `map`: tilted ~35° over the ecliptic, framing every orbit, orbit lines drawn in a thin line pass (map only).
  - `focus`: framing a body at `d = R / sin(θ)` for a target apparent size, the framing each scene uses today
    (`PLANET_DIST`, `SUN.dist`, Earth's off-centre look), so posters and look stay comparable.
  - `orbit`: free yaw / pitch / zoom around the focused body with damping. Pointer drag, wheel and pinch, keyboard
    (arrows rotate when the canvas has focus, `+` / `-` zoom). Input lives in the adapter, not in React.
- **Picking on the CPU.** Ray against the body table with the same camera matrices: nine bodies plus moons, no GPU
  readback. The renderer exports `projectBody(id)` (centre + apparent radius, the code already exists in
  `sphereOnScreen` for the lens pass), which replaces the adapter's estimates and drives the halo.
- **View inset.** When the docked panel opens the camera shifts its principal point (off-axis projection) so the body
  stays centred in the free area. Today the adapter translates the canvas element instead.

### Travel and the FTL bubble

- A trip is a real flight: the camera moves along a world-space path from A to B while a warp bubble post pass hides
  the distance. Spool (0.9 s), cruise (held as long as the stories need, 6.5 s total by default), exit with the flash.
  The adapter already holds the cruise on the tuned 2.5 s curve (`curveTime`), so the timing contract does not change.
- **Edge bubble** (fixes batch, "FTL bubble"): a pass inside `haze.wgsl` / `composite.wgsl` weighted by velocity.
  Inside a radius `r0` the view is clean; past it, radial blur toward the centre (N taps along the radius), barrel
  lensing in the ring, and Doppler tint: ahead blue-shifted, edges red-shifted, from the star temperature through the
  existing blackbody fit. Stars compress forward with relativistic aberration `cos θ' = (cos θ + β) / (1 + β cos θ)`
  in `ftlstars.wgsl` (Müller & Weiskopf; JRelStarFlight for the Planck colour).
- **First load:** `arrive(body)` starts inside the bubble at cruise and exits into the map; the shell then shows the
  route with "Empezá acá: Tierra". Once per session (sessionStorage). It waits for WebGPU; without it, the poster cuts in.
- **Skip-travel and reduced motion:** a 0.5 s crossfade (renderer) or a CSS fade around still frames. "Llegar ahora"
  jumps the trip to its exit (~0.7 s), never a hard cut.

## 3. React <-> scene API

`@site/scene/api` (root workspace `scene`, package `@site/scene`):

- `contract.ts`: types and plain constants only. `public.d.ts` is what the host type-checks against (`types`
  condition); the host's compiler never reads the renderer or WGSL, so the shader work cannot break the site's
  typecheck. `index.ts` is the runtime entry and asserts it matches `public.d.ts`.
- `createSceneController({ storage })` then `init(canvas)`. One controller per page, created when its chunk loads
  (`src/space/scene.ts`), kept across routes; `pause()` off the space routes and in hidden tabs.
- Commands: `setBody`, `travelTo`, `arrive`, `skipTravel`, `setCameraMode`, `setViewInset`, `pick`.
  Queries: `body`, `phase`, `capabilities`, `bodyScreenCircle`, `posterUrl`, `stats`, `resolved()`.
  Events (`on`): `ready`, `fallback`, `travel-start`, `travel-end`, `pick`, `camera`, `resolved`.
- `settings` is the scene's own framework-free store (`settings/store.ts`). The host injects its storage
  (`src/space/autosave.ts`), which debounces writes and reports Guardando / Guardado / error with Reintentar.
- The host owns content, URLs, all DOM UI, audio and copy. The scene owns pixels, camera, timing, quality.

STUB in the adapter today (`scene/src/api/adapter.ts`): `map` shows the Sun, `orbit` = `focus`, `bodyScreenCircle`
is a per-body estimate (`RADIUS_EST`), `pick` hits only the framed body, `setViewInset` is a CSS translate.
`capabilities` reports all of this (`map: false`, `freeCamera: false`, `picking: 'focused'`, `exactScreenCircles:
false`), so the shell can adapt without version checks.

## 4. Data model

`src/space/stops.ts`, plain data shared by the shell, the tests and (next) the prerender:

| Stop    | Body    | Content                                               |
| ------- | ------- | ----------------------------------------------------- |
| sol     | Sol     | Home                                                  |
| tierra  | Tierra  | faku-org: JobIt, LearnIt, MindVault, SearchIt, Cipher |
| luna    | Luna    | Blog                                                  |
| marte   | Marte   | WeFaber, Libraria, Talentum                           |
| jupiter | Júpiter | OhMy (apps listed as its moons)                       |
| saturno | Saturno | Eternum, Lux                                          |
| neptuno | Neptuno | Ad Astra, Novum ("En pausa")                          |
| salto   | FTL     | Roadmap (En preparación)                              |
| pulsar  | Púlsar  | Contact                                               |

- A `Stop` has the body, title, kind (`home | projects | blog | roadmap | contact`), orgs, projects (each project on
  exactly one stop, tested), an optional `status` override, `moons`, and `travel` lines.
- **Travel stories** = the stop's own lines + the latest milestone of each project (`travelStories`), so they grow
  with `config.ts` and need no separate authoring. Add a `travel` line to a stop when its projects are not enough.
- Jupiter's moons: the scene draws the four Galilean moons it already has; the seven OhMy apps are labels in the DOM
  (panel list now, labels around the planet once `projectBody` exists). No invented moons.

## 5. Audio

Principle: vacuum is silent. Everything audible comes from inside the ship. Off by default (house rule), starts only
after a user gesture with Sonido on, one Web Audio graph in the host (`src/space/audio/`), no dependency.

- **Buses:** `master` (Volumen) -> `ship` (hull hum: low filtered noise + a 40-60 Hz tone with a slow LFO, ducked at
  rest), `ftl` (spool: rising band-passed noise sweep + sub; release: short noise burst with the exit flash), `ui`
  (one short tick per action, never looped), `radio` (the planet signal).
- **Radio per planet:** a real mission sonification, played as if received: band-pass ~300-3000 Hz, light saturation,
  a bed of static, fading in on arrival and out on departure. Candidates (verify licence and credit line per file
  before shipping; CC BY 4.0 or public domain only):

  | Body    | Source                                                                                         |
  | ------- | ---------------------------------------------------------------------------------------------- |
  | Tierra  | Chorus waves, Van Allen Probes EMFISIS (University of Iowa)                                    |
  | Júpiter | Juno Waves at Ganymede / Jupiter (University of Iowa, CC BY 4.0)                               |
  | Saturno | Cassini RPWS radio emissions, ring-plane crossing (University of Iowa); JPL "Sounds of Saturn" |
  | Neptuno | Voyager 2 plasma wave data (University of Iowa)                                                |
  | Marte   | Perseverance SuperCam microphone (NASA/JPL-Caltech/LANL/CNES): real air, real sound            |
  | Púlsar  | Vela or PSR B0329+54 radio pulses (radio observatory recordings, licence to check)             |
  | Sol     | SOHO / helioseismology sonification (licence to check)                                         |
  | Luna    | No radio: silence and static (no atmosphere, no magnetosphere)                                 |

- Files: mono Opus 32-48 kbps loops of 20-30 s (~150 KB), fetched on `travel-start` to that body.
- Credits: a list in Ajustes > Sonido and in `scene/ASSETS.md`, same format as the textures.

## 6. Performance

- Tiers stay as they are (`settings/schema.ts`, Baja / Media / Alta / Ultra + Automática with the existing state
  machine). The map view adds LOD and orbit lines, budgeted so Alta stays under 8 ms GPU at 1440p on the reference
  RTX 5070 (today a single body is 0.5-1.9 ms at 720p, 2-7 ms at 1440p DSF 2).
- **Textures on demand.** Today every map loads at start (~12 MB of JPG/PNG in the build). Load the destination's maps
  on `travel-start` (the cruise hides the decode), the next stop on the route in idle time, and 2K variants on Baja.
- The canvas renders only on the space routes and in visible tabs; reduced motion renders still frames only.
- The main bundle never waits for the scene: the scene is a separate chunk (~420 KB) loaded after first paint.

## 7. SEO and fallback

- The canvas is decoration (`aria-hidden`); every word of content is DOM text from `config.ts` and `stops.ts`.
- **Next step:** `vite-plugins/seo.ts` emits one prerendered page per stop from `stops.ts` (title, description,
  canonical, JSON-LD `ItemList` of the projects, the panel content as HTML) and `/timeline/`. The shell then reads the
  stop from the path instead of the hash (`/#tierra` today). Crawlers and no-JS readers get the same content without
  WebGPU.
- **Fallback posters** (`scene/posters/*.webp`, baked on Dawn by `bake.ts`): shown without WebGPU, with Escena 3D off,
  and on init errors, with a one-line note. Re-bake a map poster once the map exists.

## 8. Migration plan

Steps marked **[renderer]** touch `renderer.ts`, the shaders or `main.ts`: they start after the shader work in
progress lands.

1. Done (this pass): `scene` as a root workspace, `@site/scene/api` contract + adapter, React shell, autosave settings,
   routes for timeline and blog.
2. Prerender per stop and path URLs (host only).
3. **[renderer]** Export `projectBody` and support a principal-point offset; drop `RADIUS_EST` and the CSS translate.
4. **[renderer]** Body table in world space + camera rig; `focus` reproduces today's framing (posters pixel-close).
5. **[renderer]** `map` camera, orbit lines, LOD, CPU picking; `capabilities.map = true`.
6. **[renderer]** `orbit` free camera input in the adapter; `capabilities.freeCamera = true`.
7. **[renderer]** Travel as a world-space flight + edge bubble pass + aberration in `ftlstars.wgsl`.
8. **[renderer]** Texture streaming per destination; 2K maps on Baja.
9. Audio engine and credits (host), assets in `scene/assets/audio/`.
10. **[renderer]** Re-bake posters (map + every body); remove the Sun-as-map stub.

Dependencies that need Faku's approval before step 1 is finished to the house standard: `tailwindcss` +
`@tailwindcss/vite` (tokens through `@theme`) and `runeicons-react` (the shell uses interim inline icons in the same
style, `src/space/icons.tsx`).
