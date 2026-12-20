import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Marked } from 'marked'
import { background, eras, orgs, projects, siteConfig, socialLinks } from '../src/config'
import { pick } from '../src/i18n/types'
import {
  BLOG_DESCRIPTION,
  BLOG_TITLE,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  OG_IMAGE,
  SITE_NAME,
  SITE_URL,
} from '../src/seo/site'
import { absoluteUrl, pageUrl } from '../src/seo/url'
import { START_STOP, stopProjects, stops, type Stop } from '../src/space/stops'
import { PLANET_FACTS } from '../src/wiki/wikiContent'
import { w as WIKI } from '../src/wiki/wikiStrings'
import { FAQ, LOCALES, STATUS_LABELS, TEXT, byStart } from './seo-copy'
import { PERSON_ID, WEBSITE_ID, person, website, wefaber } from './seo-graph'
import { applyHead, esc, type Page, type Post } from './seo-html'

const markdown = new Marked({ gfm: true, breaks: true })

/* ─── Page builders ─── */

export function homePage(posts: Post[]): Page {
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

export function blogIndexPage(posts: Post[]): Page {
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

export function postPage(post: Post): Page {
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
export function wikiPage(stop: Stop, index = false): Page {
  const body = pick(stop.body, 'en')
  const what = pick(stop.title, 'en')
  const title = index ? `Portfolio wiki — ${SITE_NAME}` : `${body} — Wiki — ${SITE_NAME}`
  const travel = stop.travel ? pick(stop.travel, 'en')[0]! : ''
  const fallback = `${body} · ${what} — ${pick(siteConfig.tagline, 'en')}. Projects, notes and milestones from ${siteConfig.name}'s portfolio.`
  const description = index
    ? 'The portfolio as text: every stop, projects, stories and milestones. No WebGPU.'
    : travel.length >= 50 && travel.length <= 165
      ? travel
      : fallback
  const canonical = index ? '/wiki' : `/wiki/${stop.id}`
  const facts = PLANET_FACTS[stop.id]
    .map((f) => `<dt>${esc(pick(f.label, 'en'))}</dt><dd>${esc(pick(f.value, 'en'))}</dd>`)
    .join('')
  const items = stopProjects(stop)
    .map(
      (p) =>
        `<li><a href="${esc(p.url)}">${esc(p.title)}</a> (${esc(p.started.slice(0, 4))}, ${esc(STATUS_LABELS.en[p.status])}) — ${esc(pick(p.description, 'en'))}</li>`,
    )
    .join('\n')
  const contact =
    stop.kind === 'home'
      ? `<h2 id="contact">${esc(pick(WIKI.contactTitle, 'en'))}</h2>
        <p><a href="mailto:${esc(siteConfig.email)}">${esc(siteConfig.email)}</a></p>
        <p>${socialLinks.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join(' · ')}</p>`
      : ''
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
        { name: 'Wiki', path: '/wiki' },
        ...(index || stop.id === START_STOP ? [] : [{ name: body, path: canonical }]),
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
        ${contact}
        <nav aria-label='${esc(pick(WIKI.navLabel, 'en'))}'><ul>${toc}</ul></nav>
        <p><a href="/">Home</a> · <a href="/blog/">Blog</a></p>
      </main>
    `,
  }
}

/**
 * The timeline (`/timeline/`): the client page is a SPA route, so without this file Nginx answers
 * 404. Own head plus an English body with the background, each era and its projects.
 */
export function timelinePage(): Page {
  const path = '/timeline'
  const title = `Timeline — ${SITE_NAME}`
  const description = `${siteConfig.name}'s path from the first game servers to WeFaber: eras, projects and milestones.`
  const eraSections = eras
    .map((era) => {
      const items = projects
        .filter((p) => p.era === era.id)
        .map(
          (p) =>
            `<li><a href="${esc(p.url)}">${esc(p.title)}</a> (${esc(p.started.slice(0, 4))}, ${esc(STATUS_LABELS.en[p.status])}) — ${esc(pick(p.description, 'en'))}</li>`,
        )
        .join('\n')
      return `<h2>${esc(pick(era.label, 'en'))} (${esc(era.range)})</h2>
        <p>${esc(pick(era.blurb, 'en'))}</p>
        ${items ? `<ul>${items}</ul>` : ''}`
    })
    .join('\n        ')

  return {
    path,
    title,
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
        name: title,
        description,
        inLanguage: 'en',
        isPartOf: { '@id': WEBSITE_ID },
        author: { '@id': PERSON_ID },
      },
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Timeline', path },
      ]),
    ],
    body: `
      <main data-prerender>
        <h1>Timeline</h1>
        <p>${esc(description)}</p>
        <h2>${esc(pick(background.heading, 'en'))}</h2>
        ${pick(background.paragraphs, 'en')
          .map((p) => `<p>${esc(p)}</p>`)
          .join('\n        ')}
        ${eraSections}
        <p><a href="/">Home</a> · <a href="/wiki/">Wiki</a> · <a href="/blog/">Blog</a></p>
      </main>
    `,
  }
}

export function audioCreditsHtml(root: string): string {
  const template = readFileSync(join(root, 'vite-plugins', 'audio-credits.html'), 'utf8')
  return applyHead(template, audioCreditsPage())
}
