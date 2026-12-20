# Fixes 2026-12-19 (v0.6.0): batch 5

Faku's review after the v0.5.0 map redesign and wiki polish. Previous batches:
[`../fixes-2026-12-19-v0.5.0/`](../fixes-2026-12-19-v0.5.0/README.md).

## Mapa

- [x] Background looks zoomed in (sky / Milky Way / stars too large on the map): bring the sky
      projection back to the scale used by the scenes.
- [x] The Sun is giant: make it smaller / proportionate on desktop and mobile, keeping the
      planets, labels and route legend clear.
- [x] Introduction to the page: add a welcome/intro to the home map experience that explains the
      portfolio-as-solar-system and how to navigate it (es/en, night glass, desktop + phone).
- [x] First visit often shows black, grey or freezes before it works: diagnose the first boot
      (prewarm, textures, arrival, surface) and show an intro/loading state until the first map
      frame is really ready; no blank black/grey flash or hang.
- [x] Scrolling far out (wheel zoom-out) in a body view transitions smoothly to the map.
- [x] Reduce the blur of the overlay layer behind the travel/route text cards.
- [x] Buttons: add backdrop blur + 120 % saturation and uniform hairline borders everywhere.

## Social

- [x] All personal social profiles use the same handle `fakusys` (X, Instagram, LinkedIn,
      GitHub) and the Twitter meta handle matches; organisation URLs stay unchanged.

## Wiki

- [x] Planet photos load slowly: optimise the wiki images (resize/compress WebP, dimensions,
      priority/lazy loading) while keeping 16:9 quality. (Wiki set 900 KB to 312 KB, 1280x720 q74.)
- [x] Hide the scrollbar on the wiki.
- [x] Right-side menu lists every section with dots so you can jump directly, keeping the
      scroll percentage and current topic.
- [x] Background images only cover a rectangle and leave the rest black; Luna is overexposed
      with wrong shadows and Jupiter has the same problem: make backgrounds full-bleed and lower
      exposure / review all images.

## Mapa (follow-up)

- [x] Saturn's rings nearly touch Neptune: spread the stops and scale the system to the shorter side
      (`min(H, W / 1.55)`). Edge gap Neptune to Saturn's ring at 1440x900: 95 to 116 px; 1024x768: 59 to 83.
- [ ] Map zoom (scroll/pinch to zoom the system map itself): not built; proposal for a later batch.
