import type { L } from '../i18n/types.ts'

// ─── Site-wide SEO constants ───

export const SITE_URL = 'https://facupresa.com'
export const SITE_NAME = 'Facundo Presa'
export const TWITTER_HANDLE = '@faku_sys'

/**
 * First sentence is a self-contained definition ("X is a Y from Z"): it is the span answer
 * engines lift verbatim, and what search snippets truncate to.
 */
export const DEFAULT_DESCRIPTION: L = {
  es: 'Facundo Presa es emprendedor, diseñador y desarrollador de Uruguay. Fundador de WeFaber, construye productos de punta a punta con Bun, TypeScript y React.',
  en: 'Facundo Presa is an entrepreneur, designer and developer from Uruguay. Founder of WeFaber, building products end to end with Bun, TypeScript and React.',
}

export const DEFAULT_TITLE: L = {
  es: 'Facundo Presa — Emprendedor, diseñador y desarrollador',
  en: 'Facundo Presa — Entrepreneur, Designer & Developer',
}

export const OG_IMAGE = {
  path: '/og.png',
  width: 1200,
  height: 630,
  type: 'image/png',
  alt: 'Facundo Presa — Entrepreneur, Design, Programming',
} as const

/** Theme colours for the browser UI (night ground, ice ground). Mirror `--surface` per theme. */
export const THEME_COLOR = { night: '#0a1021', ice: '#eef9fd' } as const

/** Routes end in a slash (`<route>/index.html`), so the trailing slash is the canonical form. */
export function pageUrl(path: string): string {
  if (path === '/') return `${SITE_URL}/`
  const withLead = path.startsWith('/') ? path : `/${path}`
  return `${SITE_URL}${withLead.endsWith('/') ? withLead : `${withLead}/`}`
}

export function absoluteUrl(pathOrUrl: string): string {
  return /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${SITE_URL}${pathOrUrl}`
}
