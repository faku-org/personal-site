import type { L } from '../i18n/types.ts'

// ─── Roadmap ───
// Only projects with a real plan behind them. Every item comes from the project's own docs or from
// `src/config.ts` (sources next to each entry). No dates and no numbers: nothing here is promised
// beyond "it is being prepared" (house rule for public brand pages). Tests enforce both.

export type RoadmapStatus = 'building' | 'preparing'

export interface RoadmapItem {
  status: RoadmapStatus
  title: L
  detail: L
}

export interface RoadmapEntry {
  /** A project id from `src/config.ts`; also the URL segment (`/roadmap/<project>/`). */
  project: string
  summary: L
  items: readonly RoadmapItem[]
}

export const roadmap: readonly RoadmapEntry[] = [
  {
    // jobit/docs/estado-y-expansion.md, "Expansión planificada".
    project: 'jobit',
    summary: {
      es: 'De buscador de empleo a un lugar donde empresas, emprendimientos y oficios también encuentran gente.',
      en: 'From a job board to a place where companies, small businesses and trades find people too.',
    },
    items: [
      {
        status: 'preparing',
        title: { es: 'Accesibilidad y navegación', en: 'Accessibility and navigation' },
        detail: {
          es: 'Una base común de accesibilidad, UX y navegación para todo el sitio.',
          en: 'One shared base of accessibility, UX and navigation across the whole site.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Privacidad y legales', en: 'Privacy and legal pages' },
        detail: {
          es: 'Qué se guarda, dónde y por qué, dicho en las páginas de privacidad y términos.',
          en: 'What is kept, where and why, written down in the privacy and terms pages.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Empresas y emprendimientos', en: 'Companies and small businesses' },
        detail: {
          es: 'Alta de empresas y emprendimientos, con su propia página dentro de JobIt.',
          en: 'Companies and small businesses sign up and get their own page inside JobIt.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Emprendedores y oficios', en: 'Entrepreneurs and trades' },
        detail: {
          es: 'Los servicios de emprendedores y oficios, junto a las ofertas de empleo.',
          en: 'Services from entrepreneurs and trades, next to the job listings.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Recomendaciones explicables', en: 'Explainable recommendations' },
        detail: {
          es: 'Un puntaje que se explica en palabras de quien mira y funciona sin cuenta, con lo que ya está en el navegador.',
          en: 'A score explained in the reader’s own terms that works without an account, from what is already in the browser.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Postulaciones con preguntas', en: 'Applications with questions' },
        detail: {
          es: 'Cada parte guarda una copia cifrada de las respuestas que el servidor no ve.',
          en: 'Each side keeps an encrypted copy of the answers that the server cannot read.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Evaluación con LearnIt', en: 'Assessment with LearnIt' },
        detail: {
          es: 'La empresa ve cómo razona la persona, no sólo el puntaje, y sólo si la persona comparte el resultado.',
          en: 'Companies see how a person reasons, not just a score, and only if that person shares the result.',
        },
      },
    ],
  },
  {
    // learnit/docs/status-and-expansion.md, "Expansion plan"; learnit/docs/roadmap.md, "Direction".
    project: 'learnit',
    summary: {
      es: 'Una plataforma de aprendizaje con IA para cualquier campo. Computación e IA van primero; los idiomas son una rama más.',
      en: 'An AI learning platform for any field. Computing and AI come first; languages become one branch among many.',
    },
    items: [
      {
        status: 'building',
        title: { es: 'Taxonomía de temas', en: 'Topic taxonomy' },
        detail: {
          es: 'Un árbol de temas que ordena cualquier campo y ubica cada camino de aprendizaje.',
          en: 'A tree of topics that organises any field and places every learning path.',
        },
      },
      {
        status: 'building',
        title: { es: 'Lecciones en bloques', en: 'Lessons made of blocks' },
        detail: {
          es: 'Bloques de lección, entrada matemática y una corrección por escalones.',
          en: 'Lesson blocks, maths input and step-by-step grading.',
        },
      },
      {
        status: 'building',
        title: { es: 'Fuentes verificadas', en: 'Verified sources' },
        detail: {
          es: 'Proveedores de fuentes con verificación y una caché compartida.',
          en: 'Source providers with verification and a shared cache.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Examen por sección', en: 'Section exams' },
        detail: {
          es: 'Un examen al cerrar cada sección, corregido en el servidor y con un informe.',
          en: 'An exam at the end of each section, graded on the server, with a report.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'La capa de MindVault', en: 'The MindVault layer' },
        detail: {
          es: 'Lo que sabés como un grafo: dominio de cada tema, olvido y un perfil de quien aprende.',
          en: 'What you know as a graph: mastery of each topic, forgetting, and a learner profile.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Calibración', en: 'Calibration' },
        detail: {
          es: 'Un banco de preguntas de calibración para ubicar el nivel con menos preguntas.',
          en: 'A calibration question bank that places your level with fewer questions.',
        },
      },
    ],
  },
  {
    // config.ts (MindVault story and milestones); learnit/docs/status-and-expansion.md (MindVault layer).
    project: 'mindvault',
    summary: {
      es: 'Sacar el conocimiento de la cabeza, guardarlo en un grafo y dejar que crezca con los agentes que lo leen.',
      en: 'Get knowledge out of your head, keep it in a graph, and let it grow with the agents that read it.',
    },
    items: [
      {
        status: 'building',
        title: { es: 'Bóveda Cruda', en: 'Raw Vault' },
        detail: {
          es: 'La primera fase: capturar conocimiento como entradas tipadas y versionadas.',
          en: 'The first phase: capture knowledge as typed, versioned entries.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Dentro de LearnIt', en: 'Inside LearnIt' },
        detail: {
          es: 'El grafo de MindVault como la memoria de quien aprende en LearnIt.',
          en: 'The MindVault graph as the learner’s memory inside LearnIt.',
        },
      },
    ],
  },
  {
    // config.ts (Novum milestones: the charter and its roadmap).
    project: 'novum',
    summary: {
      es: 'La carta orgánica define el mundo antes de construirlo. El roadmap sale de ahí.',
      en: 'The charter defines the world before it is built. The roadmap comes from it.',
    },
    items: [
      {
        status: 'preparing',
        title: { es: 'Alfa', en: 'Alpha' },
        detail: {
          es: 'La primera etapa del roadmap de la carta orgánica.',
          en: 'The first stage of the charter’s roadmap.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Beta', en: 'Beta' },
        detail: {
          es: 'La etapa siguiente, antes de la primera versión.',
          en: 'The next stage, before the first release.',
        },
      },
    ],
  },
  {
    // config.ts (Ad Astra story: "Waiting on the platform").
    project: 'adastra',
    summary: {
      es: 'El próximo capítulo depende de la plataforma.',
      en: 'The next chapter depends on the platform.',
    },
    items: [
      {
        status: 'preparing',
        title: { es: 'Project ROMA o FiveM Enhanced', en: 'Project ROMA or FiveM Enhanced' },
        detail: {
          es: 'Rol sobre GTA VI con Project ROMA, o arrancar sobre FiveM Enhanced cuando se estabilice.',
          en: 'Roleplay on GTA VI with Project ROMA, or a start on FiveM Enhanced once it settles.',
        },
      },
    ],
  },
  {
    // config.ts (Talentum milestones), without the figures.
    project: 'talentum',
    summary: {
      es: 'La estructura ya está; lo que falta son creadores.',
      en: 'The structure is in place; what it needs now is creators.',
    },
    items: [
      {
        status: 'preparing',
        title: { es: 'Los primeros creadores', en: 'The first creators' },
        detail: {
          es: 'Acompañar a los primeros creadores y medir cuánto crecen.',
          en: 'Work with the first creators and measure how much they grow.',
        },
      },
      {
        status: 'preparing',
        title: { es: 'Gestión personalizada', en: 'Personalised management' },
        detail: {
          es: 'Gestión de creadores por niveles junto a un socio, con automatización de engagement y consejos.',
          en: 'Tiered creator management with a partner, with automated engagement and advice.',
        },
      },
    ],
  },
]

export const roadmapByProject: Readonly<Record<string, RoadmapEntry>> = Object.fromEntries(
  roadmap.map((r) => [r.project, r]),
)
