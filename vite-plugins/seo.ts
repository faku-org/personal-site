/**
 * Build-time SEO / GEO / AEO plugin.
 *
 * The site is a client-rendered SPA, which means the HTML a crawler downloads
 * is an empty `<div id="root">`. Social scrapers and most AI crawlers do not run
 * JavaScript, so they would see nothing. This plugin fixes that at build time:
 *
 *  1. Fills the `<!--seo-head-->` / `<!--seo-body-->` placeholders in
 *     `index.html` with the home page's meta tags, JSON-LD and a static,
 *     content-bearing fallback inside `#root` (React replaces it on mount).
 *  2. Emits a prerendered `blog/index.html` and `blog/<slug>/index.html` per
 *     post, each with its own title, Open Graph tags, JSON-LD and article body,
 *     and `wiki/index.html` + `wiki/<stop>/index.html` for the text wiki.
 *  3. Emits `sitemap.xml` and `llms-full.txt`, both generated from the same
 *     sources as the site (`src/config.ts`, `posts/`).
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import matter from 'gray-matter'
import { Marked } from 'marked'
import type { Plugin } from 'vite'
import { background, orgs, projects, siteConfig, socialLinks } from '../src/config'
import { pick, type Locale } from '../src/i18n/types'
import { START_STOP, stopById as STOPS, stopProjects, stops, type Stop } from '../src/space/stops'
import { PLANET_FACTS } from '../src/wiki/wikiContent'
import { w as WIKI } from '../src/wiki/wikiStrings'
import {
  BLOG_DESCRIPTION,
  BLOG_TITLE,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  OG_IMAGE,
  SITE_NAME,
  SITE_URL,
  TWITTER_HANDLE,
  absoluteUrl,
  pageUrl,
} from '../src/seo/site'

/* ─── Posts ─── */

interface Post {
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

const markdown = new Marked({ gfm: true, breaks: true })

function isoDate(value: unknown): string {
  const d = value instanceof Date ? value : new Date(String(value))
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString().slice(0, 10)
}

/** Mirrors `src/blog/blogLoader.ts`: same required fields, same slug rule, same sort. */
function loadPosts(root: string): Post[] {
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

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

/** JSON inside a `<script>` must not be able to close the tag. */
function jsonLd(graph: object[]): string {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll(
    '<',
    '\\u003c',
  )
  return `<script type="application/ld+json">${json}</script>`
}

/* ─── Structured data ─── */

const PERSON_ID = `${SITE_URL}/#person`
const WEBSITE_ID = `${SITE_URL}/#website`

const person = {
  '@type': 'Person',
  '@id': PERSON_ID,
  name: siteConfig.name,
  url: `${SITE_URL}/`,
  email: siteConfig.email,
  jobTitle: 'Founder, WeFaber',
  description: DEFAULT_DESCRIPTION.en,
  image: absoluteUrl(OG_IMAGE.path),
  address: { '@type': 'PostalAddress', addressCountry: 'UY' },
  nationality: { '@type': 'Country', name: 'Uruguay' },
  sameAs: socialLinks.map((s) => s.url),
  worksFor: { '@type': 'Organization', name: 'WeFaber', url: 'https://wefaber.net' },
  knowsAbout: [
    'Software engineering',
    'Product design',
    'TypeScript',
    'React',
    'Bun',
    'Applied AI',
    'Entrepreneurship',
  ],
}

const website = {
  '@type': 'WebSite',
  '@id': WEBSITE_ID,
  url: `${SITE_URL}/`,
  name: SITE_NAME,
  description: DEFAULT_DESCRIPTION.en,
  inLanguage: ['en', 'es'],
  publisher: { '@id': PERSON_ID },
  // Freshness signal for answer engines: the day this build was made.
  dateModified: new Date().toISOString().slice(0, 10),
}

/* ─── Localized SEO copy ─── */

const LOCALES: readonly Locale[] = ['en', 'es']

const STATUS_LABELS = {
  en: { live: 'live', building: 'building', archived: 'archived', concept: 'concept' },
  es: { live: 'activo', building: 'en curso', archived: 'archivado', concept: 'concepto' },
} as const

const TEXT = {
  en: {
    organizations: 'Organizations',
    projects: 'Projects',
    questions: 'Questions',
    contact: 'Contact',
    milestones: 'Milestones',
    home: 'Home',
    route: 'Route through the system (text wiki)',
    blog: 'Blog',
    fullContent: 'full content',
    source: 'Source',
    generated: "generated at build time from the site's own content. Summary version:",
    url: 'URL',
    started: 'Started',
    status: 'Status',
    role: 'Role',
    stack: 'Stack',
    tags: 'Tags',
    email: 'Email',
  },
  es: {
    organizations: 'Organizaciones',
    projects: 'Proyectos',
    questions: 'Preguntas',
    contact: 'Contacto',
    milestones: 'Hitos',
    home: 'Inicio',
    route: 'Ruta por el sistema (wiki en texto)',
    blog: 'Blog',
    fullContent: 'contenido completo',
    source: 'Fuente',
    generated: 'generado en tiempo de build desde el contenido del sitio. Versión resumida:',
    url: 'URL',
    started: 'Inicio',
    status: 'Estado',
    role: 'Rol',
    stack: 'Stack',
    tags: 'Etiquetas',
    email: 'Email',
  },
} as const

const FAQ = {
  en: [
    { q: `Who is ${siteConfig.name}?`, a: DEFAULT_DESCRIPTION.en },
    {
      q: `What projects has ${siteConfig.name} built?`,
      a: 'Thirteen projects, from Ad Astra (2021) to JobIt (2026).',
    },
    {
      q: `Where does ${siteConfig.name} publish his work?`,
      a: 'On GitHub: github.com/fakusys, github.com/faku-org, github.com/wefaber, github.com/novum-org and github.com/adastra-org.',
    },
    { q: `How can I contact ${siteConfig.name}?`, a: `By email at ${siteConfig.email}.` },
  ],
  es: [
    { q: `¿Quién es ${siteConfig.name}?`, a: DEFAULT_DESCRIPTION.es },
    {
      q: `¿Qué proyectos hizo ${siteConfig.name}?`,
      a: 'Trece proyectos, de Ad Astra (2021) a JobIt (2026).',
    },
    {
      q: `¿Dónde publica su trabajo ${siteConfig.name}?`,
      a: 'En GitHub: github.com/fakusys, github.com/faku-org, github.com/wefaber, github.com/novum-org y github.com/adastra-org.',
    },
    { q: `¿Cómo se contacta a ${siteConfig.name}?`, a: `Por mail: ${siteConfig.email}.` },
  ],
} as const

/** Ties the person to the studio as its founder, so engines connect both entities. */
const wefaber = {
  '@type': 'Organization',
  '@id': 'https://wefaber.net/#org',
  name: 'WeFaber',
  url: 'https://wefaber.net',
  founder: { '@id': PERSON_ID },
}

/* ─── Pages ─── */

interface Page {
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
    `<meta name="theme-color" content="#03050b" />`,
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

function between(html: string, start: string, end: string, replacement: string): string {
  const from = html.indexOf(start)
  const to = html.indexOf(end)
  if (from === -1 || to === -1) throw new Error(`[seo] marker ${start} not found in index.html`)
  return html.slice(0, from + start.length) + replacement + html.slice(to)
}

function applyPage(html: string, page: Page): string {
  const withHead = between(html, HEAD_START, HEAD_END, `\n    ${renderHead(page)}\n    `)
  return between(withHead, BODY_START, BODY_END, page.body)
}

/* ─── Page builders ─── */

const byStart = [...projects].sort((a, b) => a.started.localeCompare(b.started))

function homePage(posts: Post[]): Page {
  const socials = socialLinks.map((s) => `<a href="${esc(s.url)}">${esc(s.label)}</a>`).join(' · ')

  const sections = LOCALES.map((locale) => {
    const t = TEXT[locale]
    const projectItems = byStart
      .map(
        (p) =>
          `<li><a href="${esc(p.url)}">${esc(p.title)}</a> (${esc(p.started.slice(0, 4))}, ${esc(STATUS_LABELS[locale][p.status])}) — ${esc(pick(p.description, locale))}</li>`,
      )
      .join('\n')
    const orgItems = orgs
      .map(
        (o) =>
          `<li><a href="${esc(o.url)}">${esc(o.name)}</a> — ${esc(pick(o.purpose, locale))}</li>`,
      )
      .join('\n')
    const faqHtml = FAQ[locale]
      .map((f) => `<h3>${esc(f.q)}</h3>\n        <p>${esc(f.a)}</p>`)
      .join('\n        ')
    return `
      <section lang="${locale}">
        <p>${esc(pick(siteConfig.tagline, locale))}</p>
        <p>${esc(pick(DEFAULT_DESCRIPTION, locale))}</p>
        <h2>${esc(pick(background.heading, locale))}</h2>
        ${pick(background.paragraphs, locale)
          .map((p) => `<p>${esc(p)}</p>`)
          .join('\n        ')}
        <h2>${esc(t.organizations)}</h2>
        <ul>${orgItems}</ul>
        <h2>${esc(t.projects)}</h2>
        <ul>${projectItems}</ul>
        ${posts.length > 0 && locale === 'en' ? `<p><a href="/blog/">${esc(t.blog)}</a></p>` : ''}
        <h2>${esc(t.questions)}</h2>
        ${faqHtml}
        <h2>${esc(t.contact)}</h2>
        <p><a href="mailto:${esc(siteConfig.email)}">${esc(siteConfig.email)}</a></p>
        <p>${socials}</p>
      </section>
    `
  }).join('\n')

  const faqGraph = {
    '@type': 'FAQPage',
    '@id': `${SITE_URL}/#faq`,
    mainEntity: LOCALES.flatMap((locale) =>
      FAQ[locale].map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    ),
  }

  const body = `
      <main data-prerender>
        <h1>${esc(siteConfig.name)}</h1>
        ${sections}
      </main>
    `

  return {
    path: '/',
    title: DEFAULT_TITLE.en,
    description: DEFAULT_DESCRIPTION.en,
    type: 'website',
    image: absoluteUrl(OG_IMAGE.path),
    graph: [website, person, wefaber, faqGraph],
    body,
  }
}

function breadcrumbs(items: { name: string; path: string }[]): object {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: pageUrl(item.path),
    })),
  }
}

function blogIndexPage(posts: Post[]): Page {
  const description = BLOG_DESCRIPTION.en
  const list =
    posts.length === 0
      ? `<p>${esc(description)}</p>\n        <p>No posts yet. The projects are on the home page, one planet per area of work, and the history is on <a href="/timeline">the timeline</a>.</p>`
      : `<ul>${posts
          .map(
            (p) =>
              `<li><a href="/blog/${p.slug}/">${esc(p.title)}</a> — <time datetime="${p.date}">${p.date}</time><br />${esc(p.description)}</li>`,
          )
          .join('\n')}</ul>`

  return {
    path: '/blog',
    title: BLOG_TITLE,
    description,
    type: 'website',
    image: absoluteUrl(OG_IMAGE.path),
    graph: [
      website,
      person,
      {
        '@type': 'Blog',
        '@id': `${pageUrl('/blog')}#blog`,
        url: pageUrl('/blog'),
        name: `${SITE_NAME} — Blog`,
        description,
        inLanguage: 'en',
        author: { '@id': PERSON_ID },
        publisher: { '@id': PERSON_ID },
        blogPost: posts.map((p) => ({
          '@type': 'BlogPosting',
          headline: p.title,
          url: pageUrl(`/blog/${p.slug}`),
        })),
      },
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Blog', path: '/blog' },
      ]),
    ],
    body: `
      <main data-prerender>
        <h1>Blog</h1>
        ${list}
        <p><a href="/">Home</a></p>
      </main>
    `,
  }
}

function postPage(post: Post): Page {
  const path = `/blog/${post.slug}`
  const image = absoluteUrl(post.cover ?? OG_IMAGE.path)

  return {
    path,
    title: post.seoTitle,
    description: post.seoDescription,
    type: 'article',
    image,
    article: { published: post.date, tags: post.tags },
    graph: [
      website,
      person,
      {
        '@type': 'BlogPosting',
        '@id': `${pageUrl(path)}#article`,
        mainEntityOfPage: pageUrl(path),
        headline: post.title,
        description: post.seoDescription,
        image,
        datePublished: post.date,
        dateModified: post.date,
        keywords: post.tags.join(', '),
        inLanguage: 'en',
        author: { '@id': PERSON_ID },
        publisher: { '@id': PERSON_ID },
      },
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Blog', path: '/blog' },
        { name: post.title, path },
      ]),
    ],
    body: `
      <main data-prerender>
        <article>
          <p><a href="/blog/">Blog</a></p>
          <h1>${esc(post.title)}</h1>
          <p><time datetime="${post.date}">${post.date}</time></p>
          ${markdown.parse(post.content.replace(/^\s*# [^\r\n]*\r?\n/, ''), { async: false })}
        </article>
      </main>
    `,
  }
}

function audioCreditsPage(): Page {
  const path = '/audio/credits.html'
  const description =
    'Sources and licences of the space sounds on facupresa.com: NASA public domain and University of Iowa CC BY 4.0 recordings.'

  return {
    path,
    title: 'Audio credits — Facundo Presa',
    description,
    type: 'website',
    image: absoluteUrl(OG_IMAGE.path),
    graph: [
      website,
      person,
      {
        '@type': 'WebPage',
        '@id': `${pageUrl(path)}#webpage`,
        url: pageUrl(path),
        name: 'Audio credits — Facundo Presa',
        description,
        inLanguage: 'es',
        isPartOf: { '@id': WEBSITE_ID },
        author: { '@id': PERSON_ID },
      },
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Audio credits', path },
      ]),
    ],
    body: '',
  }
}

/**
 * The text wiki (`/wiki/<stop>/`): its own head and an English body per stop, so the URLs in the
 * sitemap are real pages and not the home HTML. `/wiki/` shows the first stop, like the client, and
 * says so with its canonical.
 */
function wikiPage(stop: Stop): Page {
  const body = pick(stop.body, 'en')
  const what = pick(stop.title, 'en')
  const title = `${body} — Wiki — ${SITE_NAME}`
  const description = stop.travel
    ? pick(stop.travel, 'en')[0]!
    : `${body} · ${what} — ${pick(siteConfig.tagline, 'en')}. ${DEFAULT_DESCRIPTION.en}`
  const canonical = `/wiki/${stop.id}`
  const facts = PLANET_FACTS[stop.id]
    .map((f) => `<dt>${esc(pick(f.label, 'en'))}</dt><dd>${esc(pick(f.value, 'en'))}</dd>`)
    .join('')
  const items = stopProjects(stop)
    .map(
      (p) =>
        `<li><a href="${esc(p.url)}">${esc(p.title)}</a> (${esc(p.started.slice(0, 4))}, ${esc(STATUS_LABELS.en[p.status])}) — ${esc(pick(p.description, 'en'))}</li>`,
    )
    .join('\n')
  const toc = stops
    .map(
      (st) =>
        `<li><a href="/wiki/${st.id}/">${esc(pick(st.body, 'en'))}</a> — ${esc(pick(st.title, 'en'))}</li>`,
    )
    .join('')

  return {
    path: canonical,
    title,
    description,
    type: 'website',
    image: absoluteUrl(OG_IMAGE.path),
    graph: [
      website,
      person,
      {
        '@type': 'WebPage',
        '@id': `${pageUrl(canonical)}#webpage`,
        url: pageUrl(canonical),
        name: title,
        description,
        inLanguage: 'en',
        isPartOf: { '@id': WEBSITE_ID },
        author: { '@id': PERSON_ID },
      },
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Wiki', path: `/wiki/${START_STOP}` },
        ...(stop.id === START_STOP ? [] : [{ name: body, path: canonical }]),
      ]),
    ],
    body: `
      <main data-prerender>
        <p>${esc(pick(WIKI.introKicker, 'en'))}</p>
        <h1>${esc(body)} — ${esc(what)}</h1>
        <p>${esc(pick(WIKI.intro, 'en'))}</p>
        <p>${esc(description)}</p>
        <h2>${esc(pick(WIKI.factsTitle, 'en'))}</h2>
        <dl>${facts}</dl>
        ${items ? `<h2>${esc(pick(WIKI.projectsTitle, 'en'))}</h2>\n        <ul>${items}</ul>` : ''}
        <nav aria-label="${esc(pick(WIKI.navLabel, 'en'))}"><ul>${toc}</ul></nav>
        <p><a href="/">Home</a> · <a href="/blog/">Blog</a></p>
      </main>
    `,
  }
}

function audioCreditsHtml(root: string): string {
  const template = readFileSync(join(root, 'vite-plugins', 'audio-credits.html'), 'utf8')
  return between(template, HEAD_START, HEAD_END, `\n    ${renderHead(audioCreditsPage())}\n    `)
}

/* ─── Machine-readable files ─── */

function sitemap(posts: Post[]): string {
  const newest = posts[0]?.date
  const entries = [
    { loc: pageUrl('/'), lastmod: undefined, changefreq: 'monthly', priority: '1.0' },
    { loc: pageUrl('/blog'), lastmod: newest, changefreq: 'weekly', priority: '0.6' },
    ...stops.map((st) => ({
      loc: pageUrl(`/wiki/${st.id}`),
      lastmod: undefined,
      changefreq: 'monthly',
      priority: '0.6',
    })),
    {
      loc: pageUrl('/audio/credits.html'),
      lastmod: undefined,
      changefreq: 'yearly',
      priority: '0.3',
    },
    ...posts.map((p) => ({
      loc: pageUrl(`/blog/${p.slug}`),
      lastmod: p.date,
      changefreq: 'yearly',
      priority: '0.5',
    })),
  ]

  const urls = entries
    .map(
      (e) =>
        `  <url>\n    <loc>${e.loc}</loc>\n${e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>\n` : ''}    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

/** The whole portfolio as one plain-text document, for language models (llmstxt.org). */
function llmsFull(posts: Post[]): string {
  const out: string[] = []

  for (const locale of LOCALES) {
    const t = TEXT[locale]
    if (out.length > 0) out.push('---', '')
    out.push(
      `# ${SITE_NAME} — ${t.fullContent}${locale === 'es' ? ' (español)' : ''}`,
      '',
      `> ${pick(DEFAULT_DESCRIPTION, locale)}`,
      '',
      `${t.source}: ${SITE_URL}/ — ${t.generated} ${SITE_URL}/llms.txt`,
      '',
      `## ${t.route}`,
      '',
      ...stops.map((st) => {
        const names = stopProjects(st).map((p) => p.title)
        return `- ${pick(st.body, locale)} — ${pick(st.title, locale)}: ${SITE_URL}/wiki/${st.id}${names.length ? ` (${names.join(', ')})` : ''}`
      }),
      '',
      `## ${pick(background.heading, locale)}`,
      '',
      ...pick(background.paragraphs, locale).flatMap((p) => [p, '']),
      `## ${t.contact}`,
      '',
      `- ${t.email}: ${siteConfig.email}`,
      ...socialLinks.map((s) => `- ${s.label}: ${s.url}`),
      '',
      `## ${t.organizations}`,
      '',
      ...orgs.map((o) => `- **${o.name}** (${o.url}): ${pick(o.purpose, locale)}`),
      '',
      `## ${t.projects}`,
      '',
    )

    for (const p of byStart) {
      out.push(`### ${p.title}`, '')
      out.push(`- ${t.url}: ${p.url}`)
      out.push(`- ${t.started}: ${p.started}`)
      out.push(`- ${t.status}: ${STATUS_LABELS[locale][p.status]}`)
      out.push(`- ${t.role}: ${pick(p.role, locale)}`)
      out.push(`- ${t.stack}: ${p.stack.join(', ')}`)
      out.push(`- ${t.tags}: ${p.tags.join(', ')}`, '')
      out.push(pick(p.description, locale), '')
      out.push(...pick(p.story, locale).flatMap((para) => [para, '']))
      if (p.milestones.length > 0) {
        out.push(`${t.milestones}:`, '')
        out.push(
          ...p.milestones.map(
            (m) => `- ${m.when} — ${pick(m.title, locale)}: ${pick(m.detail, locale)}`,
          ),
          '',
        )
      }
    }
  }

  if (posts.length > 0) {
    out.push('## Blog', '')
    for (const post of posts) {
      out.push(
        `### ${post.title}`,
        '',
        `URL: ${pageUrl(`/blog/${post.slug}`)}`,
        `Published: ${post.date}`,
        '',
        post.content.trim(),
        '',
      )
    }
  }

  return out.join('\n')
}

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
        // `/wiki/` is the first stop's page (canonical points there), like the client route.
        emit('wiki/index.html', applyPage(template, wikiPage(STOPS[START_STOP])))
        for (const st of stops) emit(`wiki/${st.id}/index.html`, applyPage(template, wikiPage(st)))
        emit('audio/credits.html', audioCreditsHtml(root))
        emit('sitemap.xml', sitemap(posts))
        emit('llms-full.txt', llmsFull(posts))
      },
    },
  }
}
