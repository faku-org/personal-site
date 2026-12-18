# personal-site

Personal site of Facundo Presa — [facupresa.com](https://facupresa.com). A Vite + React + TypeScript single-page app built as a chronological portfolio, with English and Spanish copy, a blog, and build-time SEO/GEO output so crawlers that do not run JavaScript get real content.

## Stack

- Vite 7, React 19, TypeScript (strict), React Router
- Bun for install, scripts and tests; oxfmt for formatting; ESLint for linting
- Build-time SEO plugin (`vite-plugins/seo.ts`) that fills head tags, JSON-LD, prerendered routes, `sitemap.xml` and `llms-full.txt`

## Getting started

Requires Bun.

```sh
bun install
bun run dev            # site on Vite's dev server
bun run dev:admin      # admin workspace
bun run dev:server     # local server workspace
```

## Scripts

| Script                 | What it does                                                         |
| ---------------------- | -------------------------------------------------------------------- |
| `bun run dev`          | Start the Vite dev server                                            |
| `bun run build`        | Type-check and build to `dist/`                                      |
| `bun run check`        | `typecheck` + `lint` + `format:check` + `test` + `site:check`        |
| `bun run site:check`   | Build and run the publication gate; writes `reports/site-check.json` |
| `bun run typecheck`    | TypeScript project check                                             |
| `bun run lint`         | ESLint                                                               |
| `bun run test`         | `bun test`                                                           |
| `bun run format`       | Format with oxfmt                                                    |
| `bun run format:check` | Check formatting with oxfmt                                          |

### Publication gate (`site:check`)

`bun scripts/site-check.ts` inspects the built `dist/` and the repo, then writes a JSON report to `reports/site-check.json` (gitignored) and exits non-zero if any check fails. It runs inside `bun run check`, so the `Checks` workflow enforces it on every pull request and push to `main` and uploads the report as the `site-check-report` artifact even when the job fails.

What it verifies:

- **Open Graph**: required `og:*` tags on every page, a real 1200x630 card under `dist/` with declared dimensions and type, Twitter card tags, article metadata.
- **Favicon**: `<link rel="icon">`, `apple-touch-icon` and manifest declarations; icon files exist, decode with matching sizes, and are not the Vite template logo (`vite.svg`).
- **SEO**: per-page title, meta description, canonical URL, `lang`, single `h1`, robots meta, `og:url` matching canonical, JSON-LD graph, unique titles/descriptions, `sitemap.xml` and `robots.txt`.
- **GEO/AEO**: prerendered `#root` content readable without JavaScript, `/llms.txt` link, `llms.txt` and `llms-full.txt`, explicit `Allow: /` groups for AI crawlers in `robots.txt`, and a complete Person/WebSite entity graph.
- **House code rules**: strict TypeScript, Bun-only lockfile/scripts/docs, no Vite template leftovers, no production sourcemaps, no `console.log`/`debugger` in `src/`, required scripts and check wiring.
- **Workflows**: `checks.yml` and `format.yml` exist, run on `pull_request` and `main` on `ubuntu-latest` with Bun and `--frozen-lockfile`, run the checks, and upload the JSON report with `if: always()`.

```sh
bun scripts/site-check.ts             # check the existing dist/
bun scripts/site-check.ts --build     # rebuild first (used by site:check)
bun scripts/site-check.ts --json      # print the JSON report to stdout
bun scripts/site-check.ts --only seo,geo
```

## Structure

```
index.html            HTML shell with SEO placeholders
vite-plugins/seo.ts   Build-time head, JSON-LD, prerender, sitemap and llms-full
src/                  React app (timeline, blog, i18n, SEO head updates)
posts/                Markdown blog posts
public/               Static files: icons, og.png, robots.txt, llms.txt, manifest
scripts/              site-check.ts (publication gate) and generate-og.py
admin/                Admin workspace
server/               Server workspace
docs/                 seo.md, design-system.md, content-sources.md
.github/workflows/    checks.yml, format.yml, deploy.yml
```

## Docs

- [`docs/seo.md`](docs/seo.md) — canonical origin, metadata, prerendering, AI crawler policy
- [`docs/design-system.md`](docs/design-system.md) — tokens, palette and type
- [`docs/content-sources.md`](docs/content-sources.md) — where copy and facts come from

## Deploy

Push to `main` triggers `.github/workflows/deploy.yml` on the org's self-hosted runner, which runs `/home/hermes/deploy/personal-site.sh`.
