import type { L } from './types'

/** Interface chrome. Page content lives in `src/config.ts`. */
export const ui = {
  heroKicker: { en: 'Portfolio', es: 'Portafolio' },
  heroLocation: { en: 'Uruguay', es: 'Uruguay' },

  backgroundLabel: { en: 'Background', es: 'Recorrido' },
  orgsLabel: { en: 'Organizations', es: 'Organizaciones' },
  orgsHeading: {
    en: (n: number) => `${n} umbrellas`,
    es: (n: number) => `${n} paraguas`,
  },
  orgsBlurb: {
    en: 'Ideas move between orgs as they find their sector.',
    es: 'Las ideas pasan de una organización a otra a medida que encuentran su sector.',
  },
  timelineLabel: { en: 'Timeline', es: 'Línea de tiempo' },

  cardCta: { en: 'Read the story', es: 'Ver la historia' },
  milestoneCount: {
    en: (n: number) => `${n} milestone${n === 1 ? '' : 's'}`,
    es: (n: number) => `${n} hito${n === 1 ? '' : 's'}`,
  },

  modalRole: { en: 'Role', es: 'Rol' },
  modalStack: { en: 'Stack', es: 'Stack' },
  modalTags: { en: 'Tags', es: 'Etiquetas' },
  modalOrg: { en: 'Organization', es: 'Organización' },
  modalBackground: { en: 'Background', es: 'Contexto' },
  modalEvolution: { en: 'Evolution', es: 'Evolución' },
  modalVisit: { en: (name: string) => `Visit ${name}`, es: (name: string) => `Ir a ${name}` },
  modalClose: { en: 'Close', es: 'Cerrar' },

  footerHeading: { en: ['Let’s work', 'together'], es: ['Trabajemos', 'juntos'] },

  themeToLight: { en: 'Switch to light mode', es: 'Cambiar a modo claro' },
  themeToDark: { en: 'Switch to dark mode', es: 'Cambiar a modo oscuro' },
  languageToggle: { en: 'Cambiar a español', es: 'Switch to English' },

  socialNav: { en: 'Social media links', es: 'Redes sociales' },

  // Timeline page (sections and the project dock)
  timelineSections: { en: 'Timeline sections', es: 'Secciones de la línea de tiempo' },
  contactLabel: { en: 'Contact', es: 'Contacto' },
  projectCount: {
    en: (n: number) => `${n} project${n === 1 ? '' : 's'}`,
    es: (n: number) => `${n} proyecto${n === 1 ? '' : 's'}`,
  },
  dockSections: { en: 'Project sections', es: 'Secciones del proyecto' },

  // Blog chrome (posts themselves are written in one language)
  blogSubtitle: {
    en: 'Notes.',
    es: 'Notas.',
  },
  blogNoPosts: {
    en: 'No posts yet.',
    es: 'Todavía no hay notas.',
  },
  blogSearch: { en: 'Search posts…', es: 'Buscar notas…' },
  blogSearchLabel: { en: 'Search blog posts', es: 'Buscar en el blog' },
  blogDateLabel: { en: 'Filter by date', es: 'Filtrar por fecha' },
  blogSeriesLabel: { en: 'Filter by series', es: 'Filtrar por serie' },
  blogTagsLabel: { en: 'Filter by tag', es: 'Filtrar por etiqueta' },
  blogAllSeries: { en: 'All series', es: 'Todas las series' },
  blogDateAll: { en: 'All', es: 'Todas' },
  blogDate30: { en: 'Last 30 days', es: 'Últimos 30 días' },
  blogDate6m: { en: 'Last 6 months', es: 'Últimos 6 meses' },
  blogDate1y: { en: 'Last year', es: 'Último año' },
  blogResults: {
    en: (n: number) => `${n} post${n === 1 ? '' : 's'}`,
    es: (n: number) => `${n} nota${n === 1 ? '' : 's'}`,
  },
  blogEmpty: {
    en: 'No posts match those filters. Try broadening the search.',
    es: 'No hay notas con esos filtros. Probá ampliando la búsqueda.',
  },
  blogBack: { en: 'Back to Blog', es: 'Volver al blog' },
  blogPrev: { en: 'Previous post', es: 'Nota anterior' },
  blogNext: { en: 'Next post', es: 'Nota siguiente' },
  blogPostNav: { en: 'Post navigation', es: 'Navegación entre notas' },
  blogSeries: {
    en: (s: string) => `Part of series: ${s}`,
    es: (s: string) => `Parte de la serie: ${s}`,
  },
  blog404: {
    en: 'This post does not exist.',
    es: 'Esta nota no existe.',
  },
  blogBrowse: { en: 'Browse all posts', es: 'Ver todas las notas' },
  backToTop: { en: 'Back to top', es: 'Volver arriba' },
} satisfies Record<string, L<unknown>>

export const statusLabels = {
  live: { en: 'Live', es: 'Activo' },
  building: { en: 'Building', es: 'En curso' },
  archived: { en: 'Archived', es: 'Archivado' },
  concept: { en: 'Concept', es: 'Concepto' },
} as const
