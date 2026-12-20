import { projects, siteConfig } from '../src/config'
import { DEFAULT_DESCRIPTION } from '../src/seo/site'
import type { Locale } from '../src/i18n/types'

/* ─── Localized SEO copy ─── */

export const LOCALES: readonly Locale[] = ['en', 'es']

export const STATUS_LABELS = {
  en: { live: 'live', building: 'building', archived: 'archived', concept: 'concept' },
  es: { live: 'activo', building: 'en curso', archived: 'archivado', concept: 'concepto' },
} as const

export const TEXT = {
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

export const FAQ = {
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

export const byStart = [...projects].sort((a, b) => a.started.localeCompare(b.started))
