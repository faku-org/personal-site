# Design

Extends the WeFaber house design (`~/.claude/standards/DESIGN.md`) and the Faku v2 identity
([faku-org/faku-design](https://github.com/faku-org/faku-design): `system/README.md`, `DESIGN.md`). Only deviations
and site specifics below. Theme: Faku `night` (default) and `ice`. Reference points: the faku-design lab, JobIt's
public pages.

## Principles specific to this site

1. **A journey, stop by stop.** The site is big but must not feel big: one stop per page, moved with buttons, the
   keyboard (← →) or a swipe. The wheel only scrolls the current stop; it never changes stop. No infinite scroll.
2. **HTML first.** Every stop is a prerendered page that reads, navigates and opens its map without JavaScript. Scripts
   only add: keyboard and swipe, the modal map, the theme toggle, back to top.
3. **The scene is behind, the UI is flat.** The space layer (`#space`) is a still today and a WebGPU scene later. The
   3D scene may use physical light (bloom, heat haze on emissive bodies like the Sun and the pulsar). The HTML UI over
   it stays flat: no glow, no halos, no blur (house glass is a tinted veil).
4. **Nothing promised that does not exist.** Roadmap items are "En preparación" or "En curso", without dates or
   numbers (tested). Stats only when sourced (`src/config.ts`).

## Tokens

Faku tokens as published by `faku-design/tokens.css` (roles, ratios and both themes are documented and tested
there). Tailwind sees only those roles (`@theme inline` in `src/styles/global.css`, default palette removed).
The site adds no colour of its own.

| Use here                                 | Role / primitive                                                                        |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| Ground, content sheet                    | `surface`                                                                               |
| Cards, map dialog, header controls       | `surface-raised` + `glass-border` rim                                                   |
| Journey bar (the only glass)             | `glass` (house veil, 80 %, no blur)                                                     |
| Primary pill, "where you are" in the bar | `brand` / `on-brand`                                                                    |
| Current stop ring on the map             | `active` (3 px, with a 3 px `surface-raised` gap)                                       |
| Bodies in the scene and in the map       | Faku primitives (`cream-50`, `amber-400`…), same in both themes, like any brand surface |

Fonts: Unbounded (display) and Stack Sans Text (UI) as variable fonts from fontsource, self-hosted and preloaded;
Averia Serif Libre only on posts that opt in (`reflective: true` in frontmatter), Latin subset. MADE Outer Sans is
never served. faku-design's TTF `@font-face` rules stay in its CSS but are never requested (the family variables
point at the fontsource families).

## Layout and shells

- **Shell** (`src/layouts/BaseLayout.astro`): `#space` (fixed, persisted across navigations) → header (FP mark,
  language, theme) → `main` → journey bar (fixed, bottom, safe-area aware) → route map (`<dialog>`).
- **Bodies sit on the right edge**, partly off screen; the reading column (760 px) stays left of them on desktop, so
  text never runs over a body. On phones the body rises at the top right and the content is a sheet (`.sheet`) that
  scrolls up over it.
- `html[data-stop]` names the current stop for the scene (PR B hooks the 3D here). Stops: `sol`, `tierra`, `luna`,
  `marte`, `jupiter`, `saturno`, `neptuno`, `salto`, `pulsar`.
- Long stops: sticky in-page navigation (`InPageNav`) and a back-to-top button after the first screen.
- Page changes: Astro View Transitions, content fades 200 ms ease-out; reduced motion keeps opacity only. The bar and
  the map do not animate on navigation; the body in `#space` crossfades (240 ms).

### Stops

| #   | Route (es / en)               | Body    | Content                                                           |
| --- | ----------------------------- | ------- | ----------------------------------------------------------------- |
| 1   | `/` · `/en/`                  | Sol     | Name, definition, tagline, "Empezar el viaje"                     |
| 2   | `/sobre-mi/` · `/en/about/`   | Tierra  | Story, facts, values, and faku-org projects ("Lo que hago yo")    |
| 3   | `/blog/` · `/en/blog/`        | Luna    | Posts (reflections); `/blog/<slug>/` reading view                 |
| 4   | `/wefaber/`                   | Marte   | WeFaber, Libraria, Talentum                                       |
| 5   | `/ohmy/`                      | Júpiter | OhMy and its apps as moons (Synapse)                              |
| 6   | `/eternum/`                   | Saturno | Eternum, the ring (El Colectivo), Lux                             |
| 7   | `/en-pausa/` · `/en/on-hold/` | Neptuno | Ad Astra, Novum                                                   |
| 8   | `/roadmap/`                   | Salto   | Systems with a real roadmap; `/roadmap/<project>/` per project    |
| 9   | `/contacto/` · `/en/contact/` | Púlsar  | Email, networks, investors, questions; sibling page `/investors/` |

Faku-org projects (JobIt, LearnIt, MindVault, SearchIt, Cipher) live on Tierra: they are what Facundo builds on his
own, before they belong to an org, and the two main products lead the list.

## Components (site-specific)

- **Journey bar** (`JourneyBar`): `← Anterior · body + page + "N de M" · Siguiente →`, plain links. The centre opens
  the map. Glass veil; its captions use `ink` (not `ink-muted`) because content can pass under the veil.
- **Route map** (`RouteMap`): every stop as a Faku orb joined in order with `Synapse`, rendered to static HTML (no
  hydration). Links sit over the orbs (44 px minimum) with visible labels placed away from the links. A modal
  `<dialog>` (Esc, focus contained, nothing underneath moves); without JS it opens through `:target` (`#mapa`).
  Two layouts: a wave (wide) and a zigzag (narrow).
- **Project card** (`ProjectCard`): solid `surface-raised`; status with icon and word; the story and milestones in a
  `<details>` (works without JS); links out open in a new tab.
- **Space layer** (`SpaceLayer`): seeded static star field and one `fk-orb` per body; Saturn's ring is a stroke split
  in a back and a front half; the pulsar's beam is a straight line. Nothing moves on its own.

## Touch flows

- Swipe left / right on the page (a clear horizontal flick, > 72 px, twice as wide as tall) moves to the next /
  previous stop. Horizontal scrollers (`[data-scroll-x]`, code blocks, tables) and the map are excluded.
- Every target is at least 44 × 44 px under `pointer: coarse` (bar steps, pills, map orbs, header controls).
- The bar stays within the safe area; the theme toggle and language switch are in the header.

## Anti-slop exceptions

`bun run --cwd <kit>/packages/slop src/cli.ts . --max-slop 15 --ignore admin,server` scores **0/100** on the site.
With exactly that command the score is 12/100: the one tell (`copy/invented-metric`) is in `_scratch/`, the
owner's git-ignored working folder, not in the site. The Faku exception for `color/blob` (orb and mesh interiors) is
inherited from faku-design and applies to the bodies in `#space` and the map.

## Done checklist additions

- [ ] The stop works with JavaScript disabled: content readable, ← → links and the map (`#mapa`) work.
- [ ] `html[data-stop]` is the right stop; the body in `#space` matches.
- [ ] No text runs over a body at rest (desktop column left of the body; phone sheet below it).
- [ ] `bun run axe`: 0 violations on every page, both themes, both languages, 1440 and 390.
- [ ] New copy in both locales (tests check completeness); no exclamation marks, no emoji.
- [ ] Roadmap items without dates or numbers.
