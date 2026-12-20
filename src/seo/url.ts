import { SITE_URL } from './site'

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
