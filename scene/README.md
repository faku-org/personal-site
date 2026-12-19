# scene

WebGPU space scene for the site (Sun, pulsar, Earth, Moon, Mars, Jupiter, Saturn, Neptune, FTL jump), built on
[vgpu](https://www.npmjs.com/package/vgpu) 0.6.0 + WGSL. Imported as-is from the `sun-ftl-spike` prototype
(2026-12-11/12); not wired into the site yet. Standalone package: not a workspace of the root, excluded from the root
ESLint.

```sh
cd scene
bun install
bun run dev        # http://localhost:5173, needs a WebGPU browser (Edge/Chrome)
bun run build      # tsc + vite build
bun test           # settings store / tiers / auto-quality
```

- `bake.ts` renders the posters (no-WebGPU fallback) on Dawn. Needs `bun pm trust` for the blocked postinstalls and,
  per the vgpu spike notes, runs under Node 22 (Bun segfaults loading the Dawn addon on Windows).
- Only the final posters are committed (`posters/<scene>.webp`); PNGs and `shots/` stay local.
- Internals: [`NOTES.md`](NOTES.md). Texture licences and credits (NASA public domain, Solar System Scope CC BY 4.0):
  [`ASSETS.md`](ASSETS.md).
