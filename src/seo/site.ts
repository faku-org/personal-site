import type { L } from '../i18n/types'

// ─── Site-wide SEO constants ───
// Shared by the browser (`useHead`) and the build-time plugin
// (`vite-plugins/seo.ts`), so the prerendered HTML and the client-side head
// updates can never disagree about the canonical origin or the default card.

export const SITE_URL = 'https://facupresa.com'
export const SITE_NAME = 'Facundo Presa'

export const DEFAULT_TITLE: L = {
  en: 'Facundo Presa — Developer and designer',
  es: 'Facundo Presa — Desarrollador y diseñador',
}

/**
 * First sentence is a self-contained definition ("X is a Y from Z"): it is the
 * span answer engines lift verbatim, and what search snippets truncate to.
 */
export const DEFAULT_DESCRIPTION: L = {
  en: 'Facundo Presa is a software developer and designer from Uruguay. Founder of WeFaber, building products with Bun, TypeScript and React.',
  es: 'Facundo Presa es desarrollador y diseñador de software de Uruguay. Fundador de WeFaber; construye productos con Bun, TypeScript y React.',
}

export const BLOG_TITLE = `Blog — ${SITE_NAME}`
export const BLOG_DESCRIPTION: L = {
  en: 'Notes by Facundo Presa on building software: Bun, TypeScript, React, WebGPU and the products behind WeFaber.',
  es: 'Notas de Facundo Presa sobre construir software: Bun, TypeScript, React, WebGPU y los productos de WeFaber.',
}

export const TWITTER_HANDLE = '@faku_sys'

export const OG_IMAGE = {
  path: '/og.png',
  width: 1200,
  height: 630,
  type: 'image/png',
  alt: {
    en: 'Facundo Presa, software developer and designer',
    es: 'Facundo Presa, desarrollador y diseñador de software',
  } satisfies L,
} as const

/**
 * Prerendered routes live at `<route>/index.html`, which a static server reaches
 * through a trailing-slash redirect, so the trailing slash is the canonical form.
 */
export function pageUrl(path: string): string {
  if (path === '/') return `${SITE_URL}/`
  if (path.endsWith('.html')) return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`
  return `${SITE_URL}${path.endsWith('/') ? path : `${path}/`}`
}

export function absoluteUrl(pathOrUrl: string): string {
  return /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${SITE_URL}${pathOrUrl}`
}
