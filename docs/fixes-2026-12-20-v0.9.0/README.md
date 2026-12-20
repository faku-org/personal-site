# Fixes 2026-12-20 (v0.9.0): batch 7

Faku's review of v0.8.0 (work DeepSeek got wrong). Spec: [`../map-3d-spec.md`](../map-3d-spec.md).
Previous batch: [`../fixes-2026-12-19-v0.8.0/`](../fixes-2026-12-19-v0.8.0/README.md).

## Mapa

- [x] [#31](https://github.com/faku-org/personal-site/issues/31) Real 3D plane: bodies on circular orbits in
      the ecliptic, orbit camera with perspective; turning the camera no longer shows a flat line.
- [x] [#32](https://github.com/faku-org/personal-site/issues/32) Body tiles no longer show their edges when
      cut (radial fade from the unclipped geometry, pads that cover rings and beams); sizes and distances
      come from real values compressed to 1/3 (`MAP_SCALE_EXP`).
- [x] [#33](https://github.com/faku-org/personal-site/issues/33) Scroll-out to the map is a continuous
      camera pull-back from the body to the far view of the system.

## Issues abiertos

- [ ] [#30](https://github.com/faku-org/personal-site/issues/30) Lint migrated from ESLint to Oxlint
      (separate PR, `chore/oxlint`, v0.8.1; runs after the map work, the T3 worktree setting is invalid).
- [ ] [#27](https://github.com/faku-org/personal-site/issues/27) Copy rewrite: waits on Faku's answers to the
      `[PREGUNTA: n]` items in `docs/copy-rewrite.md`.
- [ ] [#28](https://github.com/faku-org/personal-site/issues/28) Blog and timeline content: waits on #27.
- [ ] [#19](https://github.com/faku-org/personal-site/issues/19) Other stages: waits on Faku's list.
- [ ] [#6](https://github.com/faku-org/personal-site/issues/6) Profile refresh: uncommitted in
      `.claude/worktrees/profile-refresh` on v0.2.1 code; waits on Faku's copy review, then a port to the
      current site.
