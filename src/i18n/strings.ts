import type { L } from './types'

/** Interface chrome. Page content lives in `src/config.ts`. */
export const ui = {
  heroKicker: { en: 'Portfolio', es: 'Portafolio' },
  heroLocation: { en: 'Uruguay', es: 'Uruguay' },

  backgroundLabel: { en: 'Background', es: 'Recorrido' },
  orgsLabel: { en: 'Where the work lives', es: 'Dónde vive el trabajo' },
  orgsHeading: {
    en: (n: number) => `${n} umbrellas`,
    es: (n: number) => `${n} paraguas`,
  },
  orgsBlurb: {
    en: 'Ideas start in one place and move as they find their sector. These are the homes they move between.',
    es: 'Las ideas arrancan en un lugar y se mueven a medida que encuentran su sector. Estos son los lugares por los que pasan.',
  },
  timelineLabel: { en: 'The Timeline', es: 'La Línea de Tiempo' },

  cardCta: { en: 'Read the story', es: 'Ver la historia' },
  milestoneCount: {
    en: (n: number) => `${n} milestone${n === 1 ? '' : 's'}`,
    es: (n: number) => `${n} hito${n === 1 ? '' : 's'}`,
  },

  modalRole: { en: 'Role', es: 'Rol' },
  modalStack: { en: 'Stack', es: 'Stack' },
  modalTags: { en: 'Tags', es: 'Etiquetas' },
  modalOrg: { en: 'Lives in', es: 'Vive en' },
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
    en: 'Thoughts on tech, design, and building things.',
    es: 'Ideas sobre tecnología, diseño y cómo construir cosas.',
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
    en: 'No posts match your filters. Try broadening your search.',
    es: 'Ninguna nota coincide con los filtros. Probá con una búsqueda más amplia.',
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
    en: "This post doesn't exist. Maybe it was moved, or perhaps it never was.",
    es: 'Esta nota no existe. Puede que se haya movido, o que nunca haya existido.',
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
