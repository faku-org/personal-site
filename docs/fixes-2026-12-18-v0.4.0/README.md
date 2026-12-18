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
