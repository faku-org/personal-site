# Design: night glass

Design language of this site (facundopresa.com / personal-site). Extends the WeFaber house design
(`~/.claude/standards/DESIGN.md`) for structure, accessibility and delivery. **For visual taste it overrides
faku-design on this site**: no navy filled panels, no lime accent, no filled controls. Faku's verdict on v0.4.0:
"la UI es horrible, quitaría los fondos de los botones y modales". This file is the answer.

Source of truth in code: [`src/styles/theme.css`](src/styles/theme.css) (tokens, recipes),
[`src/space/space.css`](src/space/space.css) (map shell, halo, panel, settings),
[`src/ui/ui.css`](src/ui/ui.css) (top bar, page shell), [`src/blog/blog.css`](src/blog/blog.css),
[`src/timeline/tl.css`](src/timeline/tl.css).

## 1. Principles

1. **The UI lives on the sky.** The map is a WebGPU solar system; every control sits directly over it. No filled
   backgrounds on buttons, panels, cards or modals. What a surface is made of: type, spacing, a hairline of glass,
   an optical cue (a scrim, a fade). Nothing else.
2. **No glow, no gradient text, no drop shadows; blur only where it is named.** Depth is a thin line that catches
   light. Blur is allowed in three places and nowhere else: buttons (`.btn`: `blur(var(--btn-blur)) saturate(120%)`,
   off under `prefers-reduced-transparency`), the travel/route text cards (3.5 to 5 px, section 5) and the reading
   pages' top veil.
3. **Glass is a line, not a pane.** A glass edge is 1 px, brighter toward the scene's light (upper right) and fading
   away from it, with a dark refraction hairline just inside. It outlines; it never fills.
4. **Legibility is designed, not hoped for.** Text never sits on a bright body without help (see section 5). Every
   text pair is measured over real screenshots, WCAG AA.
5. **One topic per view.** A screen with more than one topic is split into sections with a left menu (desktop: a
   fixed index, one section at a time; phone: tabs). A section that grows long is split again (the timeline filters
   by organisation once an era has six or more projects).
6. **Autosave everywhere.** No Save buttons. A field saves itself (debounced 500 ms) and says so: Guardando… /
   Guardado / error with Reintentar. Buttons exist only for actions that are not saving: destructive (Restablecer
   todo), sending, navigating.
7. **Calm.** One living element per screen: on the map it is the scene (and the halo's slow highlight), on the
   reading pages nothing loops. Motion explains a change of state.
8. **Keyboard and touch are first-class.** Visible focus (2 px ink ring), 36 px targets with a fine pointer, 44 px
   with a coarse one, full keyboard (arrows walk the route, Esc closes the top layer), names for every icon-only
   control. Spanish (rioplatense) and English via i18n.

## 2. Tokens

All tokens are Tailwind v4 `@theme` roles (`--color-*: initial` clears the stock palette: only the roles below
exist). Components use roles, never raw values.

### Colour roles

Ratios are against `sky` (#03050b). Over the live scene they are measured, see section 5.

| Role          | Value                    | Use                                                     | Ratio on sky |
| ------------- | ------------------------ | ------------------------------------------------------- | ------------ |
| `sky`         | `#03050b`                | the canvas: night behind everything                     | -            |
| `ink`         | `#f4f1ea`                | starlight: text, active marks, focus ring               | 18.1:1       |
| `ink-2`       | `#c8c5be`                | secondary text, resting controls                        | 11.8:1       |
| `ink-3`       | `#9a978f`                | captions and meta (13 px and up only)                   | 7.0:1        |
| `line`        | `rgb(244 241 234 / .2)`  | decorative hairline (dividers, route line); never text  | 1.6:1        |
| `line-strong` | `rgb(244 241 234 / .48)` | outline of a control that is not glass (select, switch) | 4.5:1        |
| `glint`       | `rgb(255 255 255 / .92)` | specular highlight on a glass stroke                    | -            |
| `shade`       | `rgb(0 0 0 / .45)`       | refraction line just inside a glass stroke              | -            |
| `live`        | `#8fe0b4`                | status Activo, Guardado                                 | 13.1:1       |
| `building`    | `#f0c97e`                | status En curso                                         | 13.0:1       |
| `danger`      | `#ff9d92`                | destructive action, errors                              | 10.2:1       |

Colour means something: only `live`, `building` and `danger` carry meaning, and always with a word and a mark (a
ring, a dot), never colour alone. There is no accent colour: emphasis is weight and full `ink`.

`prefers-contrast: more` lifts `ink-2`, `ink-3` and `line`. `forced-colors` drops the glass pseudo-elements for a
1 px `CanvasText` border.

### Type

One family: **Archivo** (variable, weight 100-900 and width 62-125 %), self-hosted. **JetBrains Mono** only for
code. The width axis is the voice: display text is set wide (`font-stretch` 116-125 %) and light (360-440), UI text
is slightly wide (104-112 %) and medium (500-620). No uppercase kickers.

| Step      | Size / line | Use                                    |
| --------- | ----------- | -------------------------------------- |
| `caption` | 13 / 18     | meta, counts, field help, route labels |
| `ui`      | 14 / 20     | controls, menu items, card text        |
| `body`    | 15 / 24     | panel text                             |
| `read`    | 17 / 28     | long reading (blog, timeline prose)    |
| `lead`    | 19 / 28     | the sentence under a title             |
| `title`   | 28 / 34     | section titles, dialog title           |
| `display` | 44 / 48     | planet name, era heading               |
| `hero`    | 64 / 66     | blog title, closing line               |

Numbers that line up (dates, counts, ratios) use `tabular-nums`. Floor: 13 px for text (11 px house floor).

### Spacing, strokes, radius

- 4 px grid (`--spacing: 4px`). Control height `--hit` = 36 px (fine pointer) / 44 px (coarse). Row 44.
- Strokes: `--stroke-hair` 1 px (every line), `--stroke-glass` 1.25 px (halo, switch track), `--stroke-focus` 2 px.
- Radius, concentric: panel/modal `--radius-panel` 20 px, control `--radius-control` 8 px (20 − 12 padding), tag 6 px,
  status dot and halo round. No pills.
- Layers: `--z-scene` 0, `--z-scrim` 2, `--z-halo` 5 (the halo itself sits under the scrims, see The halo), `--z-ui` 10,
  `--z-panel` 20, `--z-overlay` 30, `--z-dialog` 40.

## 3. The glass recipe

Used by every outline in the site. It paints on `::before`/`::after` of an element that has **no background**.

```css
.glass {
  position: relative;
  isolation: isolate;
  --glass: 0.55;
} /* 0..1: strength of the stroke */
.glass::before {
  /* the bright line */
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: conic-gradient(
      from var(--light-angle),
      /* 50deg: up and to the right */
      rgb(255 255 255 / calc(var(--glass) * 1.5)) 0deg,
      /* brightest at the light */
      rgb(255 255 255 / calc(var(--glass) * 0.3)) 140deg,
      /* fading away from it */
      rgb(255 255 255 / calc(var(--glass) * 0.62)) 180deg,
      rgb(255 255 255 / calc(var(--glass) * 1.5)) 360deg
    )
    border-box;
  mask:
    linear-gradient(#000 0 0) content-box exclude,
    linear-gradient(#000 0 0); /* ring only */
}
.glass::after {
  /* the refraction line */
  content: '';
  position: absolute;
  inset: 1px;
  border-radius: calc(var(--r) - 1px);
  box-shadow: inset 0 0 0 1px var(--color-shade);
  opacity: min(1, calc(var(--glass) * 2));
}
```

`--glass` is the only knob: `0` nothing, `.28` resting option, `.42` button, `.5` hover/card, `.72` primary,
`.9` chosen. States change `--glass`, never a fill. A native control that cannot take the mask (`<select>`) uses a
real `1px solid var(--color-line-strong)` border instead.

The **edge line** (panel, dock) is the same idea on one side: a 1 px line brightest at the top (toward the light),
fading down, with the dark line beside it.

## 4. Motion

| What                              | Duration      | Easing                                   |
| --------------------------------- | ------------- | ---------------------------------------- |
| hover, press, colour, stroke      | 120 ms        | `ease-out` `cubic-bezier(.2,0,0,1)`      |
| panel, dock, dialog in            | 180 ms        | `ease-out`                               |
| layout (scene shifts for a panel) | 240 ms        | `ease-out`                               |
| section change                    | 200 ms        | `ease-out`, opacity + 6 px lift          |
| halo appears / follows a body     | 240 ms        | `ease-glass` `cubic-bezier(.45,0,.15,1)` |
| halo highlight                    | 28 s per turn | linear                                   |

- Press: `scale(.98)`. One press scale for the whole site.
- **Reduced motion**: all durations collapse to ~0, section change is opacity only, the panel fades instead of
  sliding, **the halo stands still** with its highlight parked on the light.
- Nothing delays an action; an endless animation exists only on the halo and runs only while it is shown.

### The halo

A selection ring for the framed planet, in `src/space/Halo.tsx` + `.halo*` in `space.css`.

- **Position is exact, not estimated.** Every animation frame it reads `controller.bodyScreen()` (the renderer's
  real `getBodyScreen()`, CSS px, `null` during travel) and sets translate/size on one element. Radius: limb + 5 %
  (at least 10 px). **Saturn: `r` is the planet alone, so the halo is at `r × 2.4`**, outside the rings.
- **Four 1 px rings cut from discs with a radial mask**: a faint base line (`ink` at 28 %), the dark refraction
  line inside it, a steady sheen toward the light (conic, brightest at `--light-angle`), and the **specular
  highlight**: a soft peak at 90 % with a dimmer one opposite, **turning once every 28 s**. At rest the peak sits on
  the light, so reduced motion shows the same picture.
- **It never competes with text.** The layer sits under the scrims, so the line fades where text sits, and a mask
  fades it out before the panel (right edge on desktop, top edge of the sheet on the phone). The scene is also framed
  between the route column and the panel (`setViewInset({left, right})`), so on desktop the body, and the halo with
  it, are centred in the free area.
- Decorative: `aria-hidden`, `pointer-events: none`.

## 5. Legibility without panels

Text sits on a live 3D scene whose brightest frames are the Sun and the lit side of Tierra. In order of preference:

1. **Place.** The scene is framed in the free area between the route column (left) and the panel (right), so planets
   do not sit under text. Text is set in the dark sky wherever the layout allows.
2. **Scrims** (optical, not panels): soft darkening gradients of `sky`, no edge, no blur, placed only where text sits:
   `scrim__top` (under the top bar), `scrim__route` (lower-left, under the route), `scrim__panel` (right column,
   when a panel is open). Travel has no scrim: the story, the where-line, the skip button and (during a trip) the
   route get small backdrop-blur cards that hug their text (5 px on the route, 3.5 px on travel), soft-edged by a
   mask, no tint (colour is kept with a small saturate). Phone variants are bottom-up sheets.
   The reading pages use a top veil over a still starfield (`TopVeil`): the sky darkens under the top bar and
   text scrolling beneath softens away through a progressive blur (sibling layers blurred 1.5 to 12 px, each
   masked to a band nearer the top), no edge, no tint. A dock has its own edge scrim (solid sky under the
   column, easing off over 96 px).
3. **Weight and size.** Text over the scene is 14 px and up, weight 500+ for UI, and `ink` / `ink-2` only (`ink-3` is
   reserved for text that sits in a scrimmed or dark zone).
4. **Modals dim the world.** A dialog paints nothing itself; the browser backdrop dims the scene (80 %, 90 % on the
   phone) and the map's own UI steps back (`data-dialog='open'`).
   The first-visit intro (`SpaceIntro`) is the one layer that covers the map: an opaque sky while the engine starts
   (no black or grey flash), a radial scrim once the first map frame is painted, the steps as one joined `.glass`
   list and one primary action. It returns from the route's info button; Esc closes it.
5. **Measure.** A Playwright script (headed Edge with the WebGPU flags of `scene/verify-planets.ts`) makes the text
   transparent, screenshots the real scene, composites the text colour over the brightest 2 % of each text box and
   checks 4.5:1 (3:1 for large text). The table for this release is in section 10; any row under AA blocks the release.

## 6. Structure rules

- **Left menu**: `.menu-item` rows with a 1 px line at the left (2 px and full `ink` for the current one), groups
  with a `.menu-group` caption. On the phone the same items become `.tabs-row` (the line moves under the label).
  `role=tablist`, arrows / Home / End move, selection in the URL hash where it should be shareable.
- **Panels float and move nothing**: the planet panel is a column bounded by an edge line; on the phone a sheet
  bounded by a top line.
- **Esc closes the top layer first**; links that leave the site are secondary actions with `rel=noopener`.
- **Section changes fade** (`.section-in`), long pages have `BackToTop`, the control strip sits above the content it
  filters.
- Icons: `runeicons-react`, outline, `currentColor`, wrapped in an `aria-hidden` span (`src/space/icons.tsx`).
  Brand logos only as inline SVG in `src/icons.tsx`.

## 7. Specimens

Class names are the API. Every specimen below has **no fill**.

### Link

```html
<a class="link" href="…">Text</a>
<!-- ink text, 1 px underline at line-strong -> ink on hover -->
```

### Button

```html
<button class="btn glass">Ajustes</button>
<!-- default: stroke .42, weight 560 -->
<a class="btn btn--primary glass">Ir a la Tierra</a>
<!-- primary: stroke .72, weight 660; one per area -->
<button class="btn btn--quiet glass">Mapa</button>
<!-- quiet: no stroke at rest, stroke .4 on hover -->
<button class="btn btn--danger glass">Restablecer todo</button>
<!-- danger: text in --color-danger -->
<button class="btn btn--quiet btn--icon glass" aria-label="Cerrar">…</button>
```

States: hover raises `--glass`; `:active` scales to .98; `:focus-visible` a 2 px `ink` ring at 3 px offset; disabled
is `ink-3` with `not-allowed`.

### Toggle

`<button role="switch" class="switch" aria-checked>`: a 40 × 22 outlined track; the thumb is a ring when off and a
solid `ink` dot (translated 18 px) when on; the word Prendido / Apagado sits beside it. State is never colour alone.

### Slider

`<input type="range" class="slider">`: a 2 px track in `line-strong`, the chosen part in `ink` (`--fill` set inline), an
18 px ring thumb with a `sky` centre so the track does not show through; the focus ring is on the thumb. The value
is printed in `caption` beside the label, tabular.

### Menu item

```html
<button role="tab" class="menu-item" aria-selected="true">Efectos</button>
```

`ink-2` at rest, `ink` on hover, `ink` + weight 620 + the 2 px `ink` line when selected.

### Card

```html
<button class="card glass">
  <span class="card__row">Título <span class="status" data-status="live">Activo</span></span
  >…
</button>
```

A row of the panel's project list: no stroke at rest (`--glass: 0`), hairline dividers between rows, the glass
stroke appears on hover and focus and the divider next to it steps aside.

### Panel without fill

`aside.panel`: a column of text with `padding-left: 28px`, bounded on its open side by the edge line. Header: prev /
next stop and close (quiet icon buttons). Title in `display`, lead in `lead`, projects as cards. On the phone it is a
bottom sheet (`min(62dvh, 560px)`) with the line on top.

### Modal without fill

`dialog.settings`: `background: transparent`, a 20 px-radius `.glass` frame (`--glass: .5`), a native backdrop that
dims the scene. Inside: title and close, a left menu (Calidad, Efectos, Movimiento, Sonido) and one section at a
time, a footer with the autosave state at the left (`Guardando…`, `Guardado` in `live`, error in `danger` with
Reintentar), the privacy line, and the destructive reset at the right. On the phone: full screen, the menu becomes
tabs.

### Status and tag

`.status`: a 7 px ring (solid for `live`) and its word, in the status colour. `.tag`: a word in a 6 px hairline box;
`button.tag` is a toggle (`aria-pressed`), selected = `ink` border.

## 8. Reading pages (Blog, Línea del tiempo, Wiki)

The same language over a calm, cheap sky: a still 2D starfield (`Starfield.tsx`, drawn once per size, no WebGPU, no
loop) with a top scrim. Blog: filters above the list (search, date, series, tags), rows with a hairline divider,
posts at 66-72 ch. Timeline: left menu with two groups (Recorrido, La línea de tiempo) and Contacto; one section at a
time, in the URL hash; an era with six or more projects gets an organisation filter; a project opens in the right
dock (`ProjectDock`, native dialog) with its context and evolution as two sections.

Wiki (`/wiki/<stop>`, also the light version for low-end machines and browsers without WebGPU): no canvas and no
scene chunk, just text, still planet images (`public/wiki/*.webp`, baked posters) and the article's own planet large
on the horizon behind the reading column (`wiki__horizon`, right/bottom, soft ground fade). Desktop has a fixed left
index of the nine stops under the name in the top bar (joined rows, active dot; it scrolls on its own when taller
than the screen); phone turns it into a horizontal tab strip pinned under the bar. The reading column (760 px) is
centred on the screen and only gives way to the index. Each article has a 16:9 photo at column width (hairline
frame), the facts as one joined row under it (two columns on the phone), orgs/projects with prose, milestones,
moons, a prev/next pager and plain-text links (`llms.txt`, `llms-full.txt`). An outline sits on the right edge
(`WikiProgress`: % read and the current section over a hairline rail with one dot per heading, title, h2 and h3,
each a button that jumps to it; under 1180 px only the dots, the label as a tooltip; the phone keeps a hairline
across the top). The page hides its scrollbar; the horizon image is full-bleed (`object-fit: cover`). Every list joins its borders and rounds only
the outer corners.

## 9. Done checklist (this site)

- [ ] No fill (`background`) or drop shadow on a control, panel or modal; `backdrop-filter` only on `.btn` and the
      named text cards.
- [ ] More than one topic = left menu / tabs. No long scroll.
- [ ] Every field autosaves with a visible state; no Save button.
- [ ] Keyboard, touch (44 px coarse), i18n es/en, reduced motion.
- [ ] Contrast measured on real screenshots at 1440 × 900 and 390 × 844, AA.
- [ ] `bun run check` and `bun run build` pass.

## 10. Contrast, measured (v0.4.0 night glass)

Real screenshots (headed Edge, WebGPU, `deviceScaleFactor` 1), 154 visible text elements over the live scene. Ratio =
text colour composited over the brightest 2 % of the pixels behind its box, with the text hidden. AA needs 4.5:1
(3:1 for text of 24 px, or 18.66 px and bold). **0 elements fail.**

Worst element per view:

| View                       | Elements | Worst element                  | Backdrop L (p98) | Ratio |
| -------------------------- | -------- | ------------------------------ | ---------------- | ----- |
| 1440 map over Sol          | 27       | `Inicio` (13 px, `ink-3`)      | 0.025            | 4.81  |
| 1440 panel over Sol        | 30       | `faku-org` (13 px, `ink-3`)    | 0.023            | 4.94  |
| 1440 panel over lit Tierra | 44       | `5 proyectos` (13 px, `ink-3`) | 0.002            | 6.94  |
| 1440 settings over Sol     | 20       | `Según la calidad` (13 px)     | 0.029            | 4.55  |
| 1440 travel overlay        | 6        | `· WeFaber` (13 px)            | 0.013            | 9.61  |
| 390 panel over Sol         | 7        | `EN` (14 px)                   | 0.032            | 7.42  |
| 390 panel over lit Tierra  | 14       | `5 proyectos` (13 px, `ink-3`) | 0.002            | 6.96  |
| 390 travel overlay         | 6        | `· WeFaber` (13 px)            | 0.076            | 4.85  |

Text that sits closest to the brightest body:

| View                      | Text                         | Size / weight | Backdrop L (p98) | Ratio |
| ------------------------- | ---------------------------- | ------------- | ---------------- | ----- |
| 1440 panel over Sol       | `Mapa` button (route column) | 13 / 560      | 0.051            | 6.02  |
| 1440 panel over Sol       | `Inicio` (route caption)     | 13 / 400      | 0.034            | 7.24  |
| 1440 map over Sol         | `Mapa` button                | 13 / 560      | 0.055            | 8.85  |
| 390 panel over Sol        | `Facundo Presa` (top bar)    | 14 / 600      | 0.042            | 10.07 |
| 390 panel over Sol        | `EN` (top bar)               | 14 / 560      | 0.032            | 7.42  |
| 390 panel over lit Tierra | `Facundo Presa` (top bar)    | 14 / 600      | 0.008            | 16.09 |
| 1440 settings over Sol    | `Resplandor` (field label)   | 16 / 580      | 0.033            | 11.16 |
| 1440 travel overlay       | story title                  | 28 / 440      | 0.009            | 15.75 |
| 390 travel overlay        | story title                  | 22 / 440      | 0.017            | 13.91 |

For reference, the bare Sun disc has L ≈ 0.88: without the framing inset and the scrims, `Mapa` over the Sun's edge
measured 2.02:1 in the first pass and the top bar on the phone 3.3-4.0:1. These are the rows that drove the
placement rule and the phone top scrim.
