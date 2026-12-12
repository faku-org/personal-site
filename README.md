# facupresa.com

Personal site of Facundo Presa, built as a journey through space: one stop per page, walked with
buttons (never infinite scroll). Spanish at the root, English under `/en/`. Static HTML that works
without JavaScript; a WebGPU scene will be mounted behind the pages later (`#space`).

Stack: Astro 7 (static) + React 19 for SSR of the [Faku design system](https://github.com/faku-org/faku-design)
components, Tailwind v4 mapped to the Faku tokens, `runeicons-react`, self-hosted fonts (fontsource). Bun only.

## Scripts

| Script               | What it does                                                                    |
| -------------------- | ------------------------------------------------------------------------------- |
| `bun run dev`        | Astro dev server (http://localhost:4321)                                        |
| `bun run build`      | Static build to `dist/` (what the VPS deploy publishes)                         |
| `bun run preview`    | Serves `dist/`                                                                  |
| `bun run check`      | `astro check` + oxlint + oxfmt `--check` + `bun test src`                       |
| `bun run axe`        | axe-core WCAG 2.2 AA on every page, both themes and languages (needs `preview`) |
| `bun run shots`      | Screenshots of every stop for design review (needs `preview`)                   |
| `bun run dev:admin`  | Drafts editor (`admin/`), publishes `.md` into `posts/`                         |
| `bun run dev:server` | API behind the drafts editor (`server/`)                                        |

Astro runs on the Bun runtime (`bun --bun astro …`): Astro 7 asks for a newer Node than many machines have.

## Where things live

- Content: `src/config.ts` (bio, orgs, projects with stories and milestones), `src/data/stops.ts` (the journey),
  `src/data/roadmap.ts`, `posts/*.md` (blog).
- Pages: `src/pages/[...stop].astro` renders every stop in both languages; posts, roadmap pages and `/investors/`
  have their own routes.
- Docs: [`docs/README.md`](docs/README.md). Design rules: [`DESIGN.md`](DESIGN.md).
