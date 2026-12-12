// sitemap.xml: every page in both languages, with hreflang alternates; lastmod from post dates.
import type { APIRoute } from 'astro'
import { allPosts, isoDate } from '../data/posts.ts'
import { roadmap } from '../data/roadmap.ts'
import { localePath, stopPath, stops } from '../data/stops.ts'
import type { L } from '../i18n/types.ts'
import { pageUrl } from '../seo/site.ts'

interface Entry {
  paths: L<string>
  lastmod?: string
  changefreq: 'weekly' | 'monthly' | 'yearly'
  priority: string
}

export const GET: APIRoute = async () => {
  const posts = await allPosts()
  const newest = posts[0] ? isoDate(posts[0].data.date) : undefined

  const entries: Entry[] = [
    ...stops.map((s) => ({
      paths: { es: stopPath(s.id, 'es'), en: stopPath(s.id, 'en') },
      lastmod: s.id === 'luna' ? newest : undefined,
      changefreq: s.id === 'luna' ? ('weekly' as const) : ('monthly' as const),
      priority: s.id === 'sol' ? '1.0' : '0.7',
    })),
    ...posts.map((p) => ({
      paths: { es: localePath('es', 'blog', p.id), en: localePath('en', 'blog', p.id) },
      lastmod: isoDate(p.data.date),
      changefreq: 'yearly' as const,
      priority: '0.5',
    })),
    ...roadmap.map((r) => ({
      paths: {
        es: localePath('es', 'roadmap', r.project),
        en: localePath('en', 'roadmap', r.project),
      },
      changefreq: 'monthly' as const,
      priority: '0.5',
    })),
    {
      paths: { es: localePath('es', 'investors'), en: localePath('en', 'investors') },
      changefreq: 'monthly',
      priority: '0.5',
    },
  ]

  const urls = entries.flatMap((e) =>
    (['es', 'en'] as const).map((locale) =>
      [
        '  <url>',
        `    <loc>${pageUrl(e.paths[locale])}</loc>`,
        `    <xhtml:link rel="alternate" hreflang="es" href="${pageUrl(e.paths.es)}" />`,
        `    <xhtml:link rel="alternate" hreflang="en" href="${pageUrl(e.paths.en)}" />`,
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${pageUrl(e.paths.es)}" />`,
        e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : '',
        `    <changefreq>${e.changefreq}</changefreq>`,
        `    <priority>${e.priority}</priority>`,
        '  </url>',
      ]
        .filter(Boolean)
        .join('\n'),
    ),
  )

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
}
