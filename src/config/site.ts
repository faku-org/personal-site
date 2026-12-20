import type { L } from '../i18n/types'

// ─── Site Configuration ───
// Content is authored per locale: `{ en: '…', es: '…' }`.

export const siteConfig = {
  name: 'Facundo Presa',
  tagline: {
    en: 'Developer and designer',
    es: 'Desarrollador y diseñador',
  } satisfies L,
  email: 'hola@facupresa.com',
}

// ─── Social Media Links ───

export const socialLinks = [
  { label: 'GitHub', url: 'https://github.com/fakusys' },
  { label: 'LinkedIn', url: 'https://linkedin.com/in/fakusys' },
  { label: 'X', url: 'https://x.com/fakusys' },
  { label: 'Instagram', url: 'https://instagram.com/fakusys' },
] as const
