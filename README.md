# personal-site

Personal site of Facundo Presa — [facupresa.com](https://facupresa.com). A Vite + React + TypeScript single-page app built as a chronological portfolio, with English and Spanish copy, a blog, and build-time SEO/GEO output so crawlers that do not run JavaScript get real content.

## Stack

- Vite 7, React 19, TypeScript (strict), React Router
- Bun for install, scripts and tests; oxfmt for formatting; Oxlint for linting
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

| Script                 | What it does                                   |
| ---------------------- | ---------------------------------------------- |
| `bun run dev`          | Start the Vite dev server                      |
| `bun run build`        | Type-check and build to `dist/`                |
| `bun run check`        | `typecheck` + `lint` + `format:check` + `test` |
| `bun run typecheck`    | TypeScript project check                       |
| `bun run lint`         | Oxlint                                         |
| `bun run test`         | `bun test`                                     |
| `bun run format`       | Format with oxfmt                              |
| `bun run format:check` | Check formatting with oxfmt                    |

## Publication gate

`.github/workflows/site.yml` calls the shared house workflow `wefaber/.github/.github/workflows/site.yml@main` on every pull request and push to `main`. It installs, builds, and runs the site gate against `dist/` and the repo, fails if anything is missing, and uploads `reports/site-check.json` as the `site-check-report` artifact even when the job fails. That JSON lists every failure with `id`, `category`, `target`, `message`, `expected` and `found`.

See [`wefaber/.github` → `SITE-GATE.md`](https://github.com/wefaber/.github/blob/main/SITE-GATE.md) for the inputs and how to run the checker locally.

What it verifies:

- **Open Graph**: required `og:*` tags on every page, a real 1200x630 card under `dist/` with declared dimensions and type, Twitter card tags, article metadata.
- **Favicon**: `<link rel="icon">`, `apple-touch-icon` and manifest declarations; icon files exist, decode with matching sizes, and are not the Vite template logo (`vite.svg`).
- **SEO**: per-page title, meta description, canonical URL, `lang`, single `h1`, robots meta, `og:url` matching canonical, JSON-LD graph, unique titles/descriptions, `sitemap.xml` and `robots.txt`.
- **GEO/AEO**: prerendered `#root` content readable without JavaScript, `/llms.txt` link, `llms.txt` and `llms-full.txt`, explicit `Allow: /` groups for AI crawlers in `robots.txt`, and a complete Person/WebSite entity graph.
- **House code rules**: strict TypeScript, Bun-only lockfile/scripts/docs, no Vite template leftovers, no production sourcemaps, no `console.log`/`debugger` in `src/`.
- **Workflows**: a workflow calls the shared site gate on `pull_request` and `push` to `main` with `contents: read`.

## Structure

```
index.html            HTML shell with SEO placeholders
vite-plugins/seo.ts   Build-time head, JSON-LD, prerender, sitemap and llms-full
src/                  React app (timeline, blog, i18n, SEO head updates)
posts/                Markdown blog posts
public/               Static files: icons, og.png, robots.txt, llms.txt, manifest
scripts/              generate-og.py
admin/                Admin workspace
server/               Server workspace
docs/                 seo.md, design-system.md, content-sources.md
.github/workflows/    checks.yml, format.yml, site.yml, deploy.yml
```

## Docs

- [`docs/seo.md`](docs/seo.md) — canonical origin, metadata, prerendering, AI crawler policy
- [`docs/design-system.md`](docs/design-system.md) — tokens, palette and type
- [`docs/content-sources.md`](docs/content-sources.md) — where copy and facts come from

## Deploy

Push to `main` triggers `.github/workflows/deploy.yml` on the org's self-hosted runner, which runs `/home/hermes/deploy/personal-site.sh`.
