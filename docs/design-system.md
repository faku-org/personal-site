# Design system

The site uses **Faku v2**, the personal design system of Facundo Presa:
[faku-org/faku-design](https://github.com/faku-org/faku-design) (rules in `system/README.md`, deviations from the house
in its `DESIGN.md`, tokens with contrast ratios in `system/tokens.css`).

It is a git dependency pinned to a release tag in `package.json`:
`"faku-design": "git+https://www.github.com/faku-org/faku-design.git#v0.2.0"`. `bun.lock` records the commit the tag
points at (`v0.2.0` → `baf6daa`), so installs stay reproducible even if a tag were moved. The package ships source (CSS and TSX); this project
compiles it (`ssr.noExternal: ['faku-design']` in `astro.config.mjs`, `allowImportingTsExtensions` in `tsconfig.json`).

```ts
import 'faku-design/tokens.css' // roles and primitives, night + ice
import 'faku-design/components.css' // fk-* classes
import { Synapse } from 'faku-design' // React components, rendered to HTML at build time
```

How the site applies it (stops, the journey bar, the map, the space layer, exceptions) is in the project
[`DESIGN.md`](../DESIGN.md). The previous Swiss timeline design that lived in this file is in git history (v0.2.x).

## Updating faku-design

1. Merge the change in faku-design and tag a release (`vX.Y.Z`).
2. Change the tag in `package.json` (`faku-design` entry), run `bun install`, and check that `bun.lock` resolves to
   the tag's commit (`git ls-remote https://github.com/faku-org/faku-design.git 'vX.Y.Z^{}'`).
3. `bun run check`, `bun run build`, `bun run preview` + `bun run axe`, and look at `bun run shots`.

The dependency URL uses `www.github.com` on purpose: for `github.com` URLs Bun downloads a tarball from the GitHub API
without credentials, which fails on a private repo; `www.github.com` makes Bun use `git`, which uses the machine's
git credentials. In CI the checks workflow rewrites that URL to SSH and reads the repo with a read-only deploy key.

faku-design depends on React too; keep this project's `react` / `react-dom` on a version that satisfies faku-design's
range, so Bun installs a single copy (two copies would break hooks during the build).
