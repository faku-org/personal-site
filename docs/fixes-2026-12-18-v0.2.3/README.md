# Fixes 2026-12-18 (v0.2.3): space scene

Faku's batch on the vgpu scene (`scene/`). Research notes at the end.

## Atmosphere and light

- [ ] Atmosphere on every body with gas, not a glow. Today only Earth raymarches single scattering (`earth.wgsl`:
      Rayleigh + Mie, view x sun steps). Mars, Jupiter, Saturn and Neptune draw `exp(-h/H)` with a fixed colour
      (`planets.wgsl`, `AURA_*`): that is why they read as glow. Generalise Earth's `atmosphere()` to a per-body
      parameter set (radius, scale heights, Rayleigh/Mie coefficients, Mie g, absorption).
- [ ] Twilight colour at the terminator: the light reaching the band must be reddened by its own optical depth
      (transmittance toward the Sun), not tinted. Mars: dust Mie, butterscotch sky and blue sunset. Neptune: methane
      absorption of red. Gas giants: thick haze, soft terminator.
- [ ] Airless bodies (Moon, Galilean moons): no atmosphere. Hard terminator, black shadows, no ambient. Add
      earthshine on the Moon's night side (faint, blue-grey) and planetshine on the Jupiter moons.
- [ ] Shadows: the Sun is an extended source, so cast shadows have umbra + penumbra (ring shadow on Saturn, moon
      shadows on Jupiter). No soft ambient fill in vacuum.
- [ ] The Galilean moons cast no shadows (Faku, 2026-12-18). `planets.wgsl` only has ring <-> planet shadows. Add:
      moon shadows on Jupiter's disc (sun ray vs each moon sphere; at 5.2 AU the Sun is ~0.05 deg in radius, so the
      penumbra is a thin rim and the umbra is nearly moon-sized), Jupiter's shadow on the moons (eclipses) and
      moon-on-moon shadows. The shadow falls on the cloud tops, so it is sharp: no atmospheric blur beyond the penumbra.

## Distortion

- [ ] Replace the noise heat haze (wrong in vacuum: shimmer is refraction by turbulent air, and space has no "up").
      Sun: no distortion. Pulsar: gravitational lensing (weak-field deflection + Beloborodov's approximation, more
      than half the surface visible). Planets with gas: limb refraction (Sun/stars behind the limb flattened ~20%,
      doubled from orbit), plus anisotropic scintillation only in the lowest layer. Airless bodies: none.

## Travel and FTL

- [ ] Arrival on first load: FTL bubble exit into the solar system, then the full map with "Empezá acá: Tierra".
- [ ] FTL bubble: blur + lensing distortion at the screen edges during the trip (warp-bubble look: stars compressed
      forward, blue-shifted ahead and red-shifted behind).
- [ ] Stories / comments about the destination project shown during the trip.

## Camera and interaction

- [ ] Free camera: orbit, zoom out to the whole system, rotate (pointer + touch + keyboard).
- [ ] Click a planet: rotating halo around it plus the project info panel.

## Sound

- [ ] Vacuum is silent: no "sound in space". Design the audio as what you hear inside the ship: hull hum, FTL spool and
      release, UI ticks. Each planet plays its real mission sonification as a "radio" signal (see sources), CC BY or
      public domain, with credit.

## UI

- [ ] The current HUD (scene buttons, sliders, settings dialog) doesn't follow the house standards. Rebuild it on
      the house design (`~/.claude/standards/DESIGN.md` + faku-design): tokens, flat UI over the scene, left-menu
      sections in Ajustes, autosave (no buttons for saving), runeicons. Debug controls only behind `?debug`.

## Decisions

- [x] Host for the scene: the current Vite + React app (Faku, 2026-12-18). Astro (`feat/astro-base`) is out.

## Research

- Atmosphere: GPU Gems 2 ch. 16 (O'Neil, single-pass scattering); Bruneton precomputed scattering (new
  implementation, `@takram/three-atmosphere` as reference); Maxime Heckel "On Rendering the Sky, Sunsets, and
  Planets"; Schneegans et al. CGF 2024 (Mie theory, Mars and Earth).
- Shadows: point source = umbra only; extended Sun = umbra + penumbra (+ antumbra). Penumbra ~500x brighter than umbra.
  Reddened lunar umbra needs an atmosphere (Earth's), not vacuum.
- Sound: University of Iowa Space Audio (Juno Waves, Cassini RPWS, Voyager; CC BY 4.0); NASA "Blast Through the Past";
  JPL "Sounds of Saturn". Vacuum approach: Hellion (only contact/vibration), Gravity (sound through structure).
- Warp bubble: Müller & Weiskopf, Alcubierre geodesics (arXiv 1107.5650), JRelStarFlight shader (apparent star
  positions + Doppler-shifted Planck colour).
- Similar projects: NASA Eyes on the Solar System; 3dsolarsystem.online (Three.js, custom GLSL, 8K textures); False
  Earth (Codrops, WebGL to WebGPU); portfolio-as-solar-system examples with R3F.
