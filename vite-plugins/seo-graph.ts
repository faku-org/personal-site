import { siteConfig, socialLinks } from '../src/config'
import { DEFAULT_DESCRIPTION, OG_IMAGE, SITE_NAME, SITE_URL } from '../src/seo/site'
import { absoluteUrl } from '../src/seo/url'

/* ─── Structured data ─── */

export const PERSON_ID = `${SITE_URL}/#person`
export const WEBSITE_ID = `${SITE_URL}/#website`

export const person = {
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

export const website = {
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

/** Ties the person to the studio as its founder, so engines connect both entities. */
export const wefaber = {
  '@type': 'Organization',
  '@id': 'https://wefaber.net/#org',
  name: 'WeFaber',
  url: 'https://wefaber.net',
  founder: { '@id': PERSON_ID },
}
