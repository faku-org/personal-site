# Fixes 2026-12-20 (v0.11.0): batch 9

Faku after v0.10.0 reached production.

## Cámara

- [x] [#35](https://github.com/faku-org/personal-site/issues/35) "La transicion de la camara sigue siendo horrible":
      the pull-back was a cut between two worlds (body scene, then map). Now one world (spec section 4): the
      body view is the map camera parked next to the body; pull-back, move-in and body-to-body moves are one
      camera move with no crossfade. Verified in real time (video, 1280 and 390): no frame where the sky,
      moons or lighting jump.

## Copy y UI

- [x] [#40](https://github.com/faku-org/personal-site/issues/40) Neptune's label is "Side projects".
- [x] [#50](https://github.com/faku-org/personal-site/issues/50) Boot loader on the optical centre on phones
      (46 % of the height at 390x844 and 1280x800).

## Pendientes

- [ ] [#39](https://github.com/faku-org/personal-site/issues/39) Pulsar as a bright point that leads to the star:
      waits on Faku confirming the reading.
- [ ] [#43](https://github.com/faku-org/personal-site/issues/43) Top-right panel borders: waits on Faku.
- [ ] [#49](https://github.com/faku-org/personal-site/issues/49) Grey moon over Jupiter: not reproduced.
- [ ] [#51](https://github.com/faku-org/personal-site/issues/51) Dotted line across Saturn's rings.
- [ ] [#52](https://github.com/faku-org/personal-site/issues/52) Neptune's label under the Route info button.
- [ ] [#53](https://github.com/faku-org/personal-site/issues/53) `tsc -p scene` errors in untouched files.
