// @ts-check
import react from '@astrojs/react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

// Static output (dist/), served by Nginx on the VPS. Routes end in a slash: `<route>/index.html`.
export default defineConfig({
  site: 'https://facupresa.com',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  // Locales are plain routes (Spanish at the root, English under /en/), built from src/data/stops.ts.
  // React renders the faku-design components (Orb, Synapse, Glass…) to HTML at build time.
  // No island is hydrated today, so the React Compiler has nothing to compile and stays off.
  integrations: [react()],
  markdown: {
    // Code colours come from CSS variables mapped to the Faku tokens (src/styles/global.css).
    shikiConfig: { theme: 'css-variables' },
  },
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  vite: {
    plugins: [tailwindcss()],
    // faku-design ships TypeScript source (`.tsx` imports): compile it as part of this project.
    ssr: { noExternal: ['faku-design'] },
  },
})
