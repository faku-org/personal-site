# Fixes 2026-12-20 (v0.12.0): batch 10

Faku's review of PR #54 (v0.11.0, one world), after it reached production.

## Mapa y escena

- [ ] [#39](https://github.com/faku-org/personal-site/issues/39) "Si el contacto pasa al sol, el pulsar no tiene
      sentido de existir": remove the Pulsar stop, Contact moves to the Sun (also settles #26).
- [x] [#55](https://github.com/faku-org/personal-site/issues/55) Moons too large, Jupiter's moons vanish edge-on,
      orbits too fast. Jupiter's moons 0.04-0.06 radii (were 0.10-0.16), periods 140-600 s (were 11-32 s), night side
      lit by a faint ambient (also #38), tile pad 4.0 so the fade no longer removes them (the vanishing). Luna is the
      real 0.27 of Earth. Verified in Edge (edge-on close-up, 1280 and 390).
- [x] [#56](https://github.com/faku-org/personal-site/issues/56) Scale: sizes ^0.42 and distances ^0.5 (separate
      exponents); Mars is ~108 u from Earth and a dot; far bodies keep a finder glow and a label. Verified in
      Edge: rest shots of every body, overview, pull-back, move-in, bridge (1280 and 390).
- [ ] [#57](https://github.com/faku-org/personal-site/issues/57) Entering the map from another page (timeline):
      the camera flies through planets or starts inside the previous one, and lands on the Sun instead of the
      overview or the previous planet.
- [ ] [#58](https://github.com/faku-org/personal-site/issues/58) `audit`: 31 code-quality findings (52/100).
