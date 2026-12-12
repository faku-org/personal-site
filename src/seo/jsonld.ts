import { orgs, projects, siteConfig, socialLinks } from '../config.ts'
import { htmlLang, type Locale } from '../i18n/types.ts'
import { stopById } from '../data/stops.ts'
import { DEFAULT_DESCRIPTION, OG_IMAGE, SITE_NAME, SITE_URL, absoluteUrl, pageUrl } from './site.ts'

// ─── Structured data (schema.org JSON-LD) ───

export const PERSON_ID = `${SITE_URL}/#person`
export const WEBSITE_ID = `${SITE_URL}/#website`

export type Graph = Record<string, unknown>[]

export function person(locale: Locale) {
  return {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: siteConfig.name,
    url: `${SITE_URL}/`,
    email: siteConfig.email,
    jobTitle:
      locale === 'es' ? 'Fundador, diseñador y desarrollador' : 'Founder, designer and developer',
    description: DEFAULT_DESCRIPTION[locale],
    image: absoluteUrl(OG_IMAGE.path),
    address: { '@type': 'PostalAddress', addressCountry: 'UY' },
    nationality: { '@type': 'Country', name: 'Uruguay' },
    sameAs: socialLinks.map((s) => s.url),
    worksFor: { '@id': 'https://wefaber.net/#org' },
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
}

export function website(locale: Locale) {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: `${SITE_URL}/`,
    name: SITE_NAME,
    description: DEFAULT_DESCRIPTION[locale],
    inLanguage: [htmlLang.es, htmlLang.en],
    publisher: { '@id': PERSON_ID },
    // Freshness signal for answer engines: the day this build was made.
    dateModified: new Date().toISOString().slice(0, 10),
  }
}

/** Ties the person to the studio as its founder, so engines connect both entities. */
export const wefaberOrg = {
  '@type': 'Organization',
  '@id': 'https://wefaber.net/#org',
  name: 'WeFaber',
  url: 'https://wefaber.net',
  founder: { '@id': PERSON_ID },
}

export function breadcrumbs(items: readonly { name: string; path: string }[]) {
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

/** The projects of a stop as an ItemList of CreativeWorks, each credited to the person. */
export function projectList(ids: readonly string[], locale: Locale, path: string) {
  return {
    '@type': 'ItemList',
    '@id': `${pageUrl(path)}#projects`,
    itemListElement: ids.map((id, i) => {
      const p = projects.find((x) => x.id === id)!
      return {
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'CreativeWork',
          name: p.title,
          url: p.url,
          description: p.description[locale],
          dateCreated: p.started,
          creator: { '@id': PERSON_ID },
        },
      }
    }),
  }
}

/** Questions people ask answer engines, answered only from facts on the site (kept from main). */
export function faq(locale: Locale) {
  const byStart = [...projects].sort((a, b) => a.started.localeCompare(b.started))
  const name = siteConfig.name
  const items =
    locale === 'es'
      ? [
          { q: `¿Quién es ${name}?`, a: DEFAULT_DESCRIPTION.es },
          {
            q: `¿Qué construyó ${name}?`,
            a: `Proyectos en orden cronológico: ${byStart.map((p) => p.title).join(', ')}.`,
          },
          {
            q: `¿Dónde publica ${name} su trabajo?`,
            a: orgs.map((o) => `${o.name} (${o.url})`).join(', ') + '.',
          },
          { q: `¿Cómo contacto a ${name}?`, a: `Por correo a ${siteConfig.email}.` },
        ]
      : [
          { q: `Who is ${name}?`, a: DEFAULT_DESCRIPTION.en },
          {
            q: `What has ${name} built?`,
            a: `Projects in chronological order: ${byStart.map((p) => p.title).join(', ')}.`,
          },
          {
            q: `Where does ${name} publish his work?`,
            a: orgs.map((o) => `${o.name} (${o.url})`).join(', ') + '.',
          },
          { q: `How can I contact ${name}?`, a: `By email at ${siteConfig.email}.` },
        ]
  return items
}

export function faqGraph(locale: Locale, path: string) {
  return {
    '@type': 'FAQPage',
    '@id': `${pageUrl(path)}#faq`,
    mainEntity: faq(locale).map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }
}

export function homeCrumb(locale: Locale) {
  return { name: stopById.sol.title[locale], path: locale === 'en' ? '/en/' : '/' }
}

/** JSON inside a `<script>` must not be able to close the tag. */
export function serialize(graph: Graph): string {
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll(
    '<',
    '\\u003c',
  )
}
