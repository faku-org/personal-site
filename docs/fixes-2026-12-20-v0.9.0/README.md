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

## Batch 8: Faku's review of PR #34

### Cámara y transiciones (Sonnet)

- [x] [#35](https://github.com/faku-org/personal-site/issues/35) Pull-back camera transition redone as one
      continuous move; the map tile blends toward the scene pose at the hand-off, so no double body
      (verified in real time, Saturn and Jupiter, 1280 and 390).
- [x] [#36](https://github.com/faku-org/personal-site/issues/36) Zoom-out to the map stays centred on the last
      body visited.
- [x] [#37](https://github.com/faku-org/personal-site/issues/37) FTL only for the navigation menu links; map ⇄
      body is a camera move (menu = FTL, map click = move-in, no travel overlay).
- [x] [#41](https://github.com/faku-org/personal-site/issues/41) Deep zoom on a body in the map enters it.

### Escena

- [x] [#38](https://github.com/faku-org/personal-site/issues/38) Jupiter's moons: textures, and still visible on
      their night side. Root cause: textures marked loaded before the renderer existed; Jupiter-shine and
      a limb rim on the night side.

### Decisiones pendientes de Faku

- [ ] [#39](https://github.com/faku-org/personal-site/issues/39) Pulsar out of context: move it, or make
      Contact the Sun.
- [ ] [#40](https://github.com/faku-org/personal-site/issues/40) "En pausa" label on the on-hold planet.

### UI (cambios manuales de Faku que se perdieron, sin commit en ninguna rama)

- [x] [#42](https://github.com/faku-org/personal-site/issues/42) Wiki background photo blurred: `--bg-frost-md`
      (12 px) on desktop, `--bg-frost-sm` (8 px) on phones.
- [~] [#43](https://github.com/faku-org/personal-site/issues/43) Planet panel (top right) without top and bottom
  borders: today it has only its left glass line; waiting on Faku to say what to change.
- [x] [#44](https://github.com/faku-org/personal-site/issues/44) Settings backdrop blurred (`--bg-frost-md`),
      dim lowered 80 → 60 % so the blur reads.

## Producción (v0.10.1)

- [x] [#47](https://github.com/faku-org/personal-site/issues/47) `/timeline` returned 404 in production: Nginx has
      no SPA fallback and the build had no `timeline/index.html`. Now prerendered with its own head, and in
      the sitemap.
