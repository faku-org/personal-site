# Fixes 2026-12-18 (v0.4.0): site UI and scene

Faku's review of PR #9 at v0.4.0. Earlier batch: [`../fixes-2026-12-18-v0.2.3/`](../fixes-2026-12-18-v0.2.3/README.md).

## UI over the scene

- [ ] The UI and its design system look bad (Faku). Remove the backgrounds from buttons and modals: the UI lives
      directly over the scene. Replace the Faku-design navy panels and lime accent on this site with a language of its
      own, written down in the project `DESIGN.md`.
- [ ] Halo: a thin semi-transparent line, like glass, that rotates around the selected planet. It must sit exactly on
      the planet (real on-screen centre and radius from the renderer, not estimates).

## Scene

- [ ] Map: the Sun on one side and the planets in order on their orbits (orbit arcs visible). Pending: which side the
      Sun is on.
- [ ] Antialiasing: edges alias (limbs, rings, moons, field lines, star sparkle).
- [ ] Galilean moons cast no shadows (carried over from v0.2.3).

## Other pages

- [ ] Redesign Blog and Línea del tiempo in the new language: visual first, then content.
