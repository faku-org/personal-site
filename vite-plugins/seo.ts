/**
 * Build-time SEO / GEO / AEO plugin.
 *
 * The site is a client-rendered SPA, which means the HTML a crawler downloads
 * is an empty `<div id="root">`. Social scrapers and most AI crawlers do not run
 * JavaScript, so they would see nothing. This plugin fixes that at build time:
 *
 *  1. Fills the `<!--seo:head-->` / `<!--seo:body-->` placeholders in
 *     `index.html` with the home page's meta tags, JSON-LD and a static,
 *     content-bearing fallback inside `#root` (React replaces it on mount).
 *  2. Emits a prerendered `blog/index.html` and `blog/<slug>/index.html` per
 *     post, each with its own title, Open Graph tags, JSON-LD and article body,
 *     `wiki/index.html` + `wiki/<stop>/index.html` for the text wiki, and
 *     `timeline/index.html`.
 *  3. Emits `sitemap.xml` and `llms-full.txt`, both generated from the same
 *     sources as the site (`src/config.ts`, `posts/`).
 */

import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { START_STOP, stopById as STOPS, stops } from '../src/space/stops'
import { llmsFull, sitemap } from './seo-files'
import { applyPage, loadPosts, type Post } from './seo-html'
import {
  audioCreditsHtml,
  blogIndexPage,
  homePage,
  postPage,
  timelinePage,
  wikiPage,
} from './seo-pages'

/* ─── Plugin ─── */

export function seo(): Plugin {
  let posts: Post[] = []
  let root = process.cwd()

  return {
    name: 'personal-site:seo',

    configResolved(config) {
      root = resolve(config.root)
      posts = loadPosts(root)
    },

    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return applyPage(html, homePage(posts))
      },
    },

    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset') throw new Error('[seo] index.html missing from the bundle')
        const template = String(index.source)

        const emit = (fileName: string, source: string) =>
          this.emitFile({ type: 'asset', fileName, source })

        emit('blog/index.html', applyPage(template, blogIndexPage(posts)))
        for (const post of posts)
          emit(`blog/${post.slug}/index.html`, applyPage(template, postPage(post)))
        // `/wiki/` is the wiki index (the client shows the first stop); own canonical and head.
        emit('wiki/index.html', applyPage(template, wikiPage(STOPS[START_STOP], true)))
        for (const st of stops) emit(`wiki/${st.id}/index.html`, applyPage(template, wikiPage(st)))
        // `/timeline/` is a SPA route: without its own file the server answers 404.
        emit('timeline/index.html', applyPage(template, timelinePage()))
        emit('audio/credits.html', audioCreditsHtml(root))
        emit('sitemap.xml', sitemap(posts))
        emit('llms-full.txt', llmsFull(posts))
      },
    },
  }
}
