import { background, orgs, siteConfig, socialLinks } from '../src/config'
import { pick } from '../src/i18n/types'
import { DEFAULT_DESCRIPTION, SITE_NAME, SITE_URL } from '../src/seo/site'
import { pageUrl } from '../src/seo/url'
import { stopProjects, stops } from '../src/space/stops'
import { LOCALES, STATUS_LABELS, TEXT, byStart } from './seo-copy'
import type { Post } from './seo-html'

/* ─── Machine-readable files ─── */

export function sitemap(posts: Post[]): string {
  const newest = posts[0]?.date
  const entries = [
    { loc: pageUrl('/'), lastmod: undefined, changefreq: 'monthly', priority: '1.0' },
    { loc: pageUrl('/blog'), lastmod: newest, changefreq: 'weekly', priority: '0.6' },
    { loc: pageUrl('/timeline'), lastmod: undefined, changefreq: 'monthly', priority: '0.6' },
    { loc: pageUrl('/wiki'), lastmod: undefined, changefreq: 'monthly', priority: '0.6' },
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
export function llmsFull(posts: Post[]): string {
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
