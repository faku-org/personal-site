import type { L } from './types.ts'

/** Interface chrome. Page content lives in `src/config.ts` and `src/data/*`. */
export const ui = {
  skip: { es: 'Saltar al contenido', en: 'Skip to content' },
  homeLink: { es: 'inicio', en: 'home' },

  // Journey bar
  journey: { es: 'Recorrido', en: 'Journey' },
  prev: { es: 'Anterior', en: 'Previous' },
  next: { es: 'Siguiente', en: 'Next' },
  of: { es: 'de', en: 'of' },
  openMap: { es: 'Abrir el mapa', en: 'Open the map' },
  mapTitle: { es: 'Mapa del viaje', en: 'Journey map' },
  mapHint: {
    es: 'Elegí una parada. Con las flechas ← → también te movés entre paradas.',
    en: 'Pick a stop. The ← → keys also move between stops.',
  },
  mapGraph: {
    es: 'Las paradas del viaje, unidas como neuronas en orden.',
    en: 'The stops of the journey, joined like neurons, in order.',
  },
  close: { es: 'Cerrar', en: 'Close' },
  youAreHere: { es: 'Estás acá', en: 'You are here' },
  backToTop: { es: 'Volver arriba', en: 'Back to top' },
  onThisPage: { es: 'En esta página', en: 'On this page' },

  // Settings
  theme: { es: 'Tema', en: 'Theme' },
  ice: { es: 'Hielo', en: 'Ice' },
  switchLanguage: { es: 'Read in English', en: 'Leer en español' },
  otherLanguageShort: { es: 'EN', en: 'ES' },

  // Home (Sol)
  heroDefinition: {
    es: 'Soy Facundo Presa, emprendedor, diseñador y desarrollador de Uruguay. Fundé WeFaber y construyo productos de punta a punta.',
    en: 'I am Facundo Presa, an entrepreneur, designer and developer from Uruguay. I founded WeFaber and build products end to end.',
  },
  heroTagline: { es: 'DREAM, THINK, MAKE IT.', en: 'DREAM, THINK, MAKE IT.' },
  heroStart: { es: 'Empezar el viaje', en: 'Start the journey' },
  heroMap: { es: 'Ver el mapa', en: 'See the map' },

  // About (Tierra)
  aboutStory: { es: 'Historia', en: 'Story' },
  aboutFacts: { es: 'Datos', en: 'Facts' },
  aboutValues: { es: 'Valores', en: 'Values' },
  aboutValuesList: {
    es: ['Humanidad', 'Libertad', 'Privacidad'],
    en: ['Humanity', 'Freedom', 'Privacy'],
  },
  aboutValuesBlurb: {
    es: 'Herramientas que respetan a quien las usa: sin datos de más, sin cuentas que no hacen falta.',
    en: 'Tools that respect the people using them: no extra data, no accounts that are not needed.',
  },
  aboutOwn: { es: 'Lo que hago yo', en: 'What I build' },

  // Projects
  projectReadStory: { es: 'Leer la historia', en: 'Read the story' },
  projectMilestones: { es: 'Hitos', en: 'Milestones' },
  projectRole: { es: 'Rol', en: 'Role' },
  projectStack: { es: 'Stack', en: 'Stack' },
  projectStarted: { es: 'Desde', en: 'Since' },
  projectVisit: { es: 'Ir a', en: 'Visit' },
  projectRoadmap: { es: 'Qué viene', en: 'What is next' },
  projectsHere: { es: 'Proyectos', en: 'Projects' },
  orgVisit: { es: 'Ir al sitio', en: 'Visit the site' },

  // Jupiter
  ohmySuite: { es: 'La suite', en: 'The suite' },
  ohmyMoons: {
    es: 'OhMy y sus lunas: Mail, Docs, Grid, Forms, Charts, Gantt y Diagrams.',
    en: 'OhMy and its moons: Mail, Docs, Grid, Forms, Charts, Gantt and Diagrams.',
  },
  ohmyBlurb: {
    es: 'Cada luna es una app que hace una sola cosa y corre entera en el navegador.',
    en: 'Each moon is an app that does one job and runs entirely in the browser.',
  },

  // Saturn
  ringTitle: { es: 'El anillo: El Colectivo', en: 'The ring: El Colectivo' },
  ringBlurb: {
    es: 'Eternum no gira solo. El anillo es El Colectivo, el equipo de clase que lo hace: estudiantes que construyen herramientas para otros estudiantes.',
    en: 'Eternum does not orbit alone. The ring is El Colectivo, the class team that makes it: students building tools for other students.',
  },

  // Neptune
  pausedLead: {
    es: 'Los proyectos que esperan su momento. No están cerrados: están quietos hasta que el contexto los vuelva a mover.',
    en: 'Projects waiting for their moment. They are not closed: they are still until the context moves them again.',
  },

  // Blog (Luna)
  blogLead: {
    es: 'La Luna no tiene luz propia: refleja la del Sol. Acá van los reflejos de lo que construyo.',
    en: 'The Moon has no light of its own: it reflects the Sun’s. These are reflections on what I build.',
  },
  blogEmpty: {
    es: 'Todavía no hay textos publicados. El primero aparece acá.',
    en: 'Nothing published yet. The first piece shows up here.',
  },
  blogBack: { es: 'Volver al blog', en: 'Back to the blog' },
  blogReading: { es: 'de lectura', en: 'read' },
  blogLanguageNote: { es: 'Texto en inglés.', en: 'Written in Spanish.' },

  // Roadmap (Salto)
  roadmapLead: {
    es: 'El salto a los sistemas que vienen. Cada uno tiene su página con lo que se está preparando, sin fechas que no se puedan cumplir.',
    en: 'The jump to the systems ahead. Each has its own page with what is being prepared, with no dates that cannot be kept.',
  },
  roadmapOpen: { es: 'Ver el roadmap', en: 'See the roadmap' },
  roadmapBack: { es: 'Todos los sistemas', en: 'All systems' },
  roadmapTitle: { es: 'Lo que viene en', en: 'What is next for' },
  roadmapNote: {
    es: 'Sin fechas: cada punto se publica cuando funciona.',
    en: 'No dates: each item ships when it works.',
  },

  // Contact (Púlsar)
  contactLead: {
    es: 'Un púlsar manda la misma señal hacia afuera, siempre. Este es el canal: escribime.',
    en: 'A pulsar sends the same signal outward, always. This is the channel: write to me.',
  },
  contactEmail: { es: 'Correo', en: 'Email' },
  contactSocial: { es: 'Redes', en: 'Social' },
  contactInvest: { es: 'Inversión', en: 'Investors' },
  contactInvestBlurb: {
    es: 'WeFaber es donde va el trabajo que busca inversión por incubadoras. Lo que hay hoy y lo que se prepara está en la página para inversores.',
    en: 'WeFaber is where the incubator-facing work goes. What exists today and what is being prepared is on the investors page.',
  },
  contactInvestLink: { es: 'Página para inversores', en: 'Investors page' },
  faqTitle: { es: 'Preguntas', en: 'Questions' },

  // Investors
  investorsTitle: { es: 'Inversores', en: 'Investors' },
  investorsLead: {
    es: 'Para quien quiera invertir en lo que construyo. Todo lo que figura acá existe hoy; lo que se prepara está marcado así.',
    en: 'For anyone who wants to invest in what I build. Everything listed here exists today; what is being prepared is marked as such.',
  },
  investorsToday: { es: 'Hoy', en: 'Today' },
  investorsNext: { es: 'En preparación', en: 'Being prepared' },
  investorsContact: { es: 'Escribime', en: 'Write to me' },

  // 404
  lostTitle: { es: 'Perdido en el espacio', en: 'Lost in space' },
  lostBody: {
    es: 'Esta página no existe, o se movió de órbita. Volvé al Sol o abrí el mapa.',
    en: 'This page does not exist, or it changed orbit. Go back to the Sun or open the map.',
  },
  lostHome: { es: 'Volver al inicio', en: 'Back home' },

  footerNote: {
    es: 'Abierto a colaboraciones y nuevos proyectos.',
    en: 'Open for collaborations and new ventures.',
  },
} satisfies Record<string, L<unknown>>

export const statusLabels = {
  live: { es: 'Activo', en: 'Live' },
  building: { es: 'En curso', en: 'Building' },
  archived: { es: 'Archivado', en: 'Archived' },
  concept: { es: 'Concepto', en: 'Concept' },
  paused: { es: 'En pausa', en: 'On hold' },
  preparing: { es: 'En preparación', en: 'Being prepared' },
} as const satisfies Record<string, L>
