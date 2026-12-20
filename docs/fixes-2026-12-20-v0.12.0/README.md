# Fixes 2026-12-20 (v0.12.0): batch 10

Faku's review of PR #54 (v0.11.0, one world), after it reached production.

## Mapa y escena

- [x] [#39](https://github.com/faku-org/personal-site/issues/39) "Si el contacto pasa al sol, el pulsar no tiene
      sentido de existir": the Pulsar is gone (stop, body, shaders, audio, wiki, SEO); the Sun panel has Home and
      Contact tabs; /#pulsar lands on the Sun (a cold
      /wiki/pulsar/ is a 404: the site gate rejects redirect stubs). Also settles #26. Verified in Edge (1280 and 390).
- [x] [#55](https://github.com/faku-org/personal-site/issues/55) Moons too large, Jupiter's moons vanish edge-on,
      orbits too fast. Jupiter's moons 0.04-0.06 radii (were 0.10-0.16), periods 140-600 s (were 11-32 s), night side
      lit by a faint ambient (also #38), tile pad 4.0 so the fade no longer removes them (the vanishing). Luna is the
      real 0.27 of Earth. Verified in Edge (edge-on close-up, 1280 and 390).
- [x] [#56](https://github.com/faku-org/personal-site/issues/56) Scale: sizes ^0.42 and distances ^0.5 (separate
      exponents); Mars is ~108 u from Earth and a dot; far bodies keep a finder glow and a label. Verified in
      Edge: rest shots of every body, overview, pull-back, move-in, bridge (1280 and 390).
- [x] [#57](https://github.com/faku-org/personal-site/issues/57) Entering the map from another page: the scene
      outlives the page, but the remount re-ran the entry (fly to the Sun from the old pose). Now
      `src/space/entry.ts` restores the camera, body and panel; only the first mount runs the entry. Verified in
      Edge: Jupiter → Timeline/Wiki/Blog → back, and map → Timeline → back (1280 and 390).
- [x] [#58](https://github.com/faku-org/personal-site/issues/58) `audit`: 31 code-quality findings (52/100). Refactored
      for the current audit pass (32 findings, 38/100): split `map.ts` and `stops.ts` by subject, extracted
      helpers in the adapters/renderer/audio/UI/seo builders and named the repeated size constants. Now `audit .`
      100/100, 0 issues, no rules muted; `bun run check` 104 pass; same views and flows in Edge (1280 and 390).
