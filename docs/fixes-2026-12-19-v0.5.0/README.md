# Fixes 2026-12-19 (v0.5.0): batch 4

Faku's review after PR #9 at v0.4.0. Previous batches:
[`../fixes-2026-12-18-v0.4.0/`](../fixes-2026-12-18-v0.4.0/README.md).

## Fixes: scene and camera

- [x] Camera entering a planet spins too much and feels dizzy. Shorten the arrival path to a
      gentle approach without a full orbit; keep the arrival skippable.
- [x] Earth is not visible from the Moon. Draw Earth in the lunar sky with its real textures,
      lit from the same Sun direction, visible from the default framing and when orbiting.
- [x] Map: the Sun on the right and the stops in order toward the left on visible orbit arcs;
      every body pickable; current stop highlighted; labels in the DOM; whole system rendered
      in WebGPU (not the Sun stub).
- [x] Solar flares look like strings of small dots; make them continuous plasma (smooth
      ribbons/strands, hot footpoints, continuous flow, flare brightening).
- [x] Moons (at least Jupiter's) look like they have no shadow: make moon shading show a clear
      terminator and make transits/eclipses frequent enough to be seen from the default view.

## Fixes: UI

- [x] Travel text loads several times in one trip: show a single story per trip, fixed when the
      trip starts, no repeated re-entry animations.
- [x] The blur box around the travel / route text is too visible: replace the boxy masks with a
      single smooth radial feather so no rectangle edge shows.
- [x] Box borders do not join with connected outlines and outer rounded corners at unions
      (joined lists, segmented option groups): join borders and round the outer corners.

## Features

- [x] LLM version: confirm and complete `llms.txt` + `llms-full.txt` (route and stop data,
      wiki links) and link them from the site.
- [x] Low End version: a text-first wiki route that needs no WebGPU (static planet images,
      light DOM) and is linked from the no-WebGPU fallback and navigation.
- [x] Wiki / textual view of everything: left index of the stops (desktop) / tabs (phone), one
      article at a time, mainly text with planet photos, the stop's own planet large on the
      horizon behind the article.

## Pending from earlier batches

- [ ] Copy rewrite (`docs/copy-rewrite.md`): proposal then apply.
- [ ] Blog and timeline content waits on the copy rewrite.
- [ ] Milky Way in Saturn and Jupiter; bright star size: waiting on Faku's call.
