import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import matter from 'gray-matter'
import { OG_IMAGE, SITE_NAME, SITE_URL, TWITTER_HANDLE } from '../src/seo/site'
import { pageUrl } from '../src/seo/url'

/* ─── Posts ─── */

export interface Post {
  slug: string
  title: string
  description: string
  seoTitle: string
  seoDescription: string
  date: string
  tags: string[]
  cover?: string
  content: string
}

function isoDate(value: unknown): string {
  const d = value instanceof Date ? value : new Date(String(value))
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString().slice(0, 10)
}

/** Mirrors `src/blog/blogLoader.ts`: same required fields, same slug rule, same sort. */
export function loadPosts(root: string): Post[] {
  const dir = join(root, 'posts')
  // A fresh checkout has no posts/ when there are no posts (git keeps no empty folders).
  if (!existsSync(dir)) return []
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) =>
    f.endsWith('.md'),
  )
  const posts: Post[] = []

  for (const file of files) {
    const { data, content } = matter(readFileSync(join(dir, file), 'utf8'))
    if (!data.title || !data.date || !data.tags || !data.author) continue

    const slug = file.split(/[\\/]/).pop()!.replace(/\.md$/, '').toLowerCase().replace(/\s+/g, '-')
    const description = String(data.description ?? '')
    posts.push({
      slug,
      title: String(data.title),
      description,
      seoTitle: String(data.seoTitle ?? data.title),
      seoDescription: String(data.seoDescription ?? description),
      date: isoDate(data.date),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [String(data.tags)],
      cover: data.cover ? String(data.cover) : undefined,
      content,
    })
  }

  return posts.sort((a, b) => b.date.localeCompare(a.date))
}

/* ─── Escaping ─── */

export function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

/** JSON inside a `<script>` must not be able to close the tag. */
export function jsonLd(graph: object[]): string {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll(
    '<',
    '\\u003c',
  )
  return `<script type="application/ld+json">${json}</script>`
}

/* ─── Pages ─── */

export interface Page {
  path: string
  title: string
  description: string
  type: 'website' | 'article'
  image: string
  graph: object[]
  /** Inner HTML of `#root`. */
  body: string
  article?: { published: string; tags: string[] }
}

function renderHead(page: Page): string {
  const url = pageUrl(page.path)
  const t = esc(page.title)
  const d = esc(page.description)
  const img = esc(page.image)

  const lines = [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1" />`,
    `<meta name="author" content="${esc(SITE_NAME)}" />`,
    // The site is night only (DESIGN.md): one theme colour, the sky.
    `<meta name="theme-color" content="#03050b" />`, // quality-ignore: tokens/ad-hoc-color static meta mirrors --color-sky; head meta cannot read CSS vars
    `<meta property="og:type" content="${page.type}" />`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${img}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
    `<meta property="og:image:type" content="${OG_IMAGE.type}" />`,
    `<meta property="og:image:alt" content="${esc(OG_IMAGE.alt.en)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:locale:alternate" content="es_LA" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:site" content="${TWITTER_HANDLE}" />`,
    `<meta name="twitter:creator" content="${TWITTER_HANDLE}" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    `<meta name="twitter:image" content="${img}" />`,
    `<meta name="twitter:image:alt" content="${esc(OG_IMAGE.alt.en)}" />`,
  ]

  if (page.article) {
    lines.push(`<meta property="article:published_time" content="${page.article.published}" />`)
    lines.push(`<meta property="article:author" content="${SITE_URL}/" />`)
    for (const tag of page.article.tags)
      lines.push(`<meta property="article:tag" content="${esc(tag)}" />`)
  }

  lines.push(jsonLd(page.graph))
  return lines.join('\n    ')
}

const HEAD_START = '<!--seo:head-->'
const HEAD_END = '<!--/seo:head-->'
const BODY_START = '<!--seo:body-->'
const BODY_END = '<!--/seo:body-->'

export function between(html: string, start: string, end: string, replacement: string): string {
  const from = html.indexOf(start)
  const to = html.indexOf(end)
  if (from === -1 || to === -1) throw new Error(`[seo] marker ${start} not found in index.html`)
  return html.slice(0, from + start.length) + replacement + html.slice(to)
}

export function applyHead(html: string, page: Page): string {
  return between(html, HEAD_START, HEAD_END, `\n    ${renderHead(page)}\n    `)
}

export function applyPage(html: string, page: Page): string {
  return between(applyHead(html, page), BODY_START, BODY_END, page.body)
}
