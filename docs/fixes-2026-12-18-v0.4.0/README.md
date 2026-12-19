# Fixes 2026-12-18 (v0.4.0): site UI and scene

Faku's review of PR #9 at v0.4.0. Earlier batch: [`../fixes-2026-12-18-v0.2.3/`](../fixes-2026-12-18-v0.2.3/README.md).

## UI over the scene

- [x] The UI and its design system look bad (Faku). Remove the backgrounds from buttons and modals: the UI lives
      directly over the scene. Replace the Faku-design navy panels and lime accent on this site with a language of its
      own, written down in the project `DESIGN.md` (verified on desktop + mobile shots).
- [x] Halo: a thin semi-transparent line, like glass, that rotates around the selected planet. It must sit exactly on
      the planet (real on-screen centre and radius from the renderer, not estimates). Uses `bodyScreen()`; open question: highlight strength.

## Scene

- [ ] Map: the Sun on one side and the planets in order on their orbits (orbit arcs visible). Pending: which side the
      Sun is on.
- [x] Antialiasing (53059f2, verified on 3x crops): edges alias (limbs, rings, moons, field lines, star sparkle).
- [x] Galilean moons cast shadows on Jupiter, Jupiter eclipses them, moon-on-moon (53059f2, verified on transit shots).

## Copy

- [ ] Rewrite the site's text: lots of empty filler, keep it concise (Faku). Proposal first in `docs/copy-rewrite.md`
      (old/new per string, es + en, questions for Faku), then apply.

## Other pages

- [~] Redesign Blog and Línea del tiempo in the new language: visual first, then content. Visual done; content
  waits on the copy rewrite; the 11-project "Velocidad" era still scrolls on desktop.

## Batch 2: camera, panel, sky, sound (Faku)

Reference: Faku's camera diagram (approach path that swings around the planet into the final view) and his earlier
concept (planet centred, the Sun visible far off when the camera rotates).

- [x] Drag to rotate around the planet (full turn, the Sun comes into view), same for every body. Pinch/wheel zoom,
      inertia, idle return (f0ad9f7; Earth with the Sun behind its limb verified on shot).
- [~] Arrival at a planet: the camera approaches along a curve that passes the planet, swings around it and settles
  into the final view (diagram). Built (f0ad9f7, 3.5 s spline, verified on mid-path frames); feel pending Faku.
- [~] Arrival at the Sun: the camera drops from above, then settles into its final view. Built (f0ad9f7); feel pending
  Faku.
- [x] The planet panel stretched to the bottom of the screen and left a large black empty area under short content.
      Now the panel and its scrim end where the content ends (desktop + phone, verified on shots).
- [~] The cosmic background is low resolution. NASA SVS Deep Star Maps 2020 under the procedural stars, 8K/4K by
  tier (0d10258), visual pass (round stars, tone, no seams, -0.3 ms). Open: Milky Way strength, size of the
  brightest stars.
- [~] Sounds. Ship interior (hum, FTL spool/cruise/release, UI ticks) + real planet radio (NASA, UIowa CC BY
  4.0), off by default; mix -22 LUFS, peaks -11 dBTP (measured). Waiting for Faku to listen.
- [~] FTL: blur + distortion at the screen edges during travel. Aberration, Doppler, bubble wall bending the outer
  20% and edge blur (9ba7633), +0.04 ms. Waiting for Faku's look.
- [x] Found while checking: the view inset moves the canvas with a CSS translate, which leaves an uncovered strip at
      the right edge; on phones a big body (the Sun) is cropped at the sides. Move the inset into the camera
      (principal-point offset) and fit the body inside the free area. Done (f0ad9f7; phone Sun and right edge verified).
- [ ] Map side: the Sun goes on the right and the planets in order toward the left (Faku's concept puts the Sun to
      the right; confirm).

## Batch 3

- [x] Júpiter grande con el panel abierto (vuelve al tamaño completo; las lunas pueden pasar bajo el panel). Verificado en desktop y mobile.
- [~] Zoom de cámara in/out: rueda/pellizco hasta 1.35 radios (Saturno 1.5, Sol 1.9), se mantiene en el planeta, teclas `+`/`-`, `zoomBy` en la API. Verificado en Tierra, Saturno y Sol. Falta: botones +/− visibles para el teléfono; en la Tierra el zoom directo cae en el lado nocturno (girar para ver el lado de día).
- [~] Texto del viaje FTL: backdrop blur con máscara radial, sin scrim oscuro, colores intactos. Verificado desktop y mobile. Abierto: la Ruta en desktop y la línea `OhMy · 2026-08` en mobile quedan algo tenues en el momento más brillante.
- [ ] Vía Láctea en Saturno y Júpiter: fotos enviadas, falta la respuesta de Faku.
- [ ] Tamaño de las estrellas brillantes: fotos enviadas, falta la respuesta de Faku.
