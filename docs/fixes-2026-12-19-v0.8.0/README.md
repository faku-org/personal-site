# Fixes 2026-12-19 (v0.8.0): batch 6

Faku's review after v0.7.0. Previous batches:
[`../fixes-2026-12-19-v0.6.0/`](../fixes-2026-12-19-v0.6.0/README.md).

## Mapa y escena

- [x] [#17](https://github.com/faku-org/personal-site/issues/17) Map planets are the real rendered objects
      (actual scene shaders/textures), optimized, without full-cost atmospheres in the map.
- [x] [#18](https://github.com/faku-org/personal-site/issues/18) Galactic background is a procedural shader
      object: modest Milky Way band and twinkling star points, extensible for later layers.
- [x] [#21](https://github.com/faku-org/personal-site/issues/21) Map is movable in 3D (drag orbit,
      wheel/pinch zoom) instead of fixed; labels, picking, rings and orbits follow the projected camera.
- [x] [#24](https://github.com/faku-org/personal-site/issues/24) Moon shadow has a natural penumbra gradient
      instead of an abrupt cut.
- [x] [#26](https://github.com/faku-org/personal-site/issues/26) Pulsar is brought up to the quality level of
      the other bodies.
- [x] [#25](https://github.com/faku-org/personal-site/issues/25) Render no longer freezes after
      seconds/minutes of viewing (surface lifecycle on auto-tier changes).
- [x] [#23](https://github.com/faku-org/personal-site/issues/23) Sounds are calm and cozy, nothing extravagant.

## Carga y fotos

- [x] [#22](https://github.com/faku-org/personal-site/issues/22) Loader reports real stages/progress for slow
      devices; lazy loading across the system; the first visit enters the Sun first with its presentation.
- [x] [#20](https://github.com/faku-org/personal-site/issues/20) Wiki planet photos are lazy + sequential
      (low -> mid -> high only when device/network allows).

- [x] [#30](https://github.com/faku-org/personal-site/issues/30) Tooling: linter migrado de ESLint a Oxlint (script `lint`, sin deps/config de ESLint).

## Pendiente / etapas

- [ ] [#19](https://github.com/faku-org/personal-site/issues/19) Continue with the other stages (pending
      confirmation of the exact list).
- [ ] [#27](https://github.com/faku-org/personal-site/issues/27) Copy rewrite (`docs/copy-rewrite.md`): proposal then apply (from earlier batches).
- [ ] [#28](https://github.com/faku-org/personal-site/issues/28) Blog and timeline content waits on the copy rewrite.
