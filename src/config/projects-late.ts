import type { Project } from './types'

// ─── Projects (2026 studio and products) ───

export const projectsLate: readonly Project[] = [
  {
    id: 'lux',
    title: 'Lux',
    url: 'https://lux.eternum.lat',
    started: '2026-05',
    era: 'velocity',
    org: 'eternum',
    status: 'live',
    tags: ['React 19', 'Bun', 'TailwindCSS', 'Radix UI', 'MSW', 'EdTech'],
    description: {
      en: 'SGRSI: IT resource and service management for UTU. Equipment, tickets, loans and requests across four roles.',
      es: 'SGRSI: gestión de recursos y servicios informáticos para UTU. Equipamiento, tickets, préstamos y solicitudes en cuatro roles.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: [
      'Bun',
      'Vite',
      'React 19',
      'TypeScript',
      'TailwindCSS v4',
      'Radix UI',
      'Recharts',
      'MSW',
    ],
    story: {
      en: [
        'Four roles (Super Admin, Administrator, Technician, Requester): inventory by serial and state, help desk, loans, requests, dashboard and a lab sheet assigning students to numbered machines per session.',
        'The public build runs on an MSW mock layer, with no account or real data.',
      ],
      es: [
        'Cuatro roles (Super Admin, Administrador, Técnico, Solicitante): inventario por serie y estado, soporte, préstamos, solicitudes, dashboard y planilla de laboratorio con máquinas numeradas por sesión.',
        'La versión pública corre sobre una capa mock con MSW, sin cuenta ni datos reales.',
      ],
    },
    milestones: [
      {
        when: '2026-04',
        title: { en: 'From static mockup', es: 'Desde el mockup estático' },
        detail: {
          en: 'Starts in the Eternum repo as HTML and CSS with no behaviour.',
          es: 'Nace en el repo de Eternum como HTML y CSS sin comportamiento.',
        },
      },
      {
        when: '2026-05',
        title: { en: 'Real app', es: 'App real' },
        detail: {
          en: 'Design system, Radix + CVA components, MSW GraphQL mock, dashboard, inventory and tickets, mostly in one push.',
          es: 'Design system, componentes Radix + CVA, mock GraphQL con MSW, dashboard, inventario y tickets, casi todo en un push.',
        },
      },
      {
        when: '2026-08',
        title: { en: 'Four roles, in production', es: 'Cuatro roles en producción' },
        detail: {
          en: '40 commits and a public demo at lux.eternum.lat.',
          es: '40 commits y demo pública en lux.eternum.lat.',
        },
      },
    ],
  },
  {
    id: 'libraria',
    title: 'Libraria',
    url: 'https://libraria.wefaber.net',
    started: '2026-06', // wefaber/libraria created 2026-06-10.
    era: 'velocity',
    org: 'wefaber',
    status: 'concept',
    tags: ['Design tokens', 'Component builder', 'React', 'Proof of concept'],
    description: {
      en: 'Visual component builder with a theme engine: manual first, AI-assisted.',
      es: 'Constructor visual de componentes con motor de temas: manual primero, asistido por IA.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: ['React 19', 'TypeScript', 'Vite', 'TailwindCSS'],
    story: {
      en: [
        'Build a component once and retheme it for another brand by swapping design tokens.',
        'Manual first: you drive, the model helps. The interface is navy liquid glass.',
      ],
      es: [
        'Construís el componente una vez y lo re-tematizás para otra marca cambiando design tokens.',
        'Manual primero: lo manejás vos, el modelo ayuda. La interfaz es liquid glass azul marino.',
      ],
    },
    milestones: [
      {
        when: '2026-06',
        title: { en: 'Manual-first builder', es: 'Constructor manual' },
        detail: {
          en: 'A visual builder over a theme engine, with the model assisting rather than driving.',
          es: 'Un constructor visual sobre un motor de temas, con el modelo asistiendo en vez de conducir.',
        },
      },
    ],
  },
  {
    id: 'learnit',
    title: 'LearnIt',
    url: 'https://github.com/faku-org/learnit',
    started: '2026-06',
    era: 'velocity',
    org: 'faku-org',
    status: 'building',
    tags: ['Astro', 'React 19', 'Elysia', 'MongoDB', 'LLM', 'SRS'],
    description: {
      en: 'AI language learning: generated exercises, spaced repetition and lessons that adapt.',
      es: 'Aprendizaje de idiomas con IA: ejercicios generados, repetición espaciada y lecciones que se adaptan.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: ['Astro', 'React 19', 'TailwindCSS v4', 'Elysia', 'MongoDB', 'Bun', 'Deepseek'],
    story: {
      en: [
        'Give it a language and a goal, and an LLM builds the learning path.',
        'Multiple choice, fill-in-the-blank and translation exercises, preloaded two ahead. "I don\'t know" asks for an explanation with key points and examples. Vocabulary saves words with conjugations and usage; Web Speech handles pronunciation.',
        'SM-2 spaced repetition with adaptive difficulty and an initial level calibration.',
      ],
      es: [
        'Le das un idioma y un objetivo, y un LLM arma el recorrido de aprendizaje.',
        'Ejercicios de opción múltiple, completar espacios y traducción, precargados de a dos. "No sé" pide una explicación con puntos clave y ejemplos. Vocabulario guarda palabras con conjugaciones y uso; Web Speech entrena pronunciación.',
        'Repetición espaciada SM-2 con dificultad adaptativa y una calibración inicial de nivel.',
      ],
    },
    milestones: [
      {
        when: '2026-06',
        title: { en: 'Scaffold and LLM integration', es: 'Base e integración con LLM' },
        detail: {
          en: 'Astro, React 19, Elysia, MongoDB with Zod, and Deepseek generating paths, exercises and grammar correction.',
          es: 'Astro, React 19, Elysia, MongoDB con Zod, y Deepseek generando caminos, ejercicios y corrección gramatical.',
        },
      },
      {
        when: '2026-06',
        title: { en: 'Auth, SRS and calibration', es: 'Auth, SRS y calibración' },
        detail: {
          en: 'Google OAuth with JWT, SM-2, adaptive difficulty and level calibration.',
          es: 'Google OAuth con JWT, SM-2, dificultad adaptativa y calibración de nivel.',
        },
      },
    ],
    links: [{ label: 'Source', url: 'https://github.com/faku-org/learnit' }],
  },
  {
    id: 'searchit',
    title: 'SearchIt',
    url: 'https://github.com/faku-org/searchit',
    started: '2026-07',
    era: 'velocity',
    org: 'faku-org',
    status: 'building',
    tags: ['Tauri', 'Rust', 'Local-first', 'CLIP', 'Photography'],
    description: {
      en: 'Desktop app for photographers: indexes a raw photo dump by faces, GPS, OCR and CLIP, entirely on-device.',
      es: 'App de escritorio para fotógrafos: indexa un volcado de fotos por caras, GPS, OCR y CLIP, todo en la máquina.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: ['Tauri', 'Rust', 'React', 'TypeScript', 'TailwindCSS', 'Leaflet'],
    story: {
      en: [
        'Point it at a folder and search by faces, GPS coordinates, text in images and CLIP embeddings.',
        'Three processes in one app (UI, server, inference), bundled as Tauri sidecars with a CI smoke test that blocks releases if they do not start.',
      ],
      es: [
        'La apuntás a una carpeta de exportados y busca por caras, coordenadas GPS, texto en las imágenes y embeddings CLIP.',
        'Tres procesos en una app (interfaz, servidor e inferencia), empaquetados como sidecars de Tauri con un smoke test en CI que frena releases si no levantan.',
      ],
    },
    milestones: [
      {
        when: '2026-07',
        title: { en: 'App, server and inference', es: 'App, servidor e inferencia' },
        detail: {
          en: 'The three pieces land together and get bundled as autostarting Tauri sidecars with a CI smoke test.',
          es: 'Las tres piezas llegan juntas y se empaquetan como sidecars de Tauri con smoke test en CI.',
        },
      },
      {
        when: '2026-07',
        title: { en: 'Import and diagnostics', es: 'Importación y diagnóstico' },
        detail: {
          en: 'Photo import, retries, diagnostics panel and localization: 19 commits in four days.',
          es: 'Importación de fotos, reintentos, panel de diagnóstico y localización: 19 commits en cuatro días.',
        },
      },
    ],
    links: [{ label: 'Source', url: 'https://github.com/faku-org/searchit' }],
  },
  {
    id: 'jobit',
    title: 'JobIt',
    url: 'https://jobs.wefaber.net',
    started: '2026-08',
    era: 'velocity',
    org: 'faku-org',
    status: 'live',
    tags: ['Bun', 'Elysia', 'React 19', 'Uruguay', 'Job board', 'Scraping'],
    description: {
      en: 'Uruguay job board for people looking for their first job.',
      es: 'Buscador de empleo en Uruguay para quien busca su primer trabajo.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: ['Bun', 'Elysia', 'React 19', 'TypeScript', 'TailwindCSS v4'],
    story: {
      en: [
        'Every field in Uruguay, with filters by field, department and schedule, a "no experience" flag, saved and discarded listings.',
        'Remembers what you are after (on-site, remote or hybrid, level, schedule, fields), highlights matches and flags listings asking for more than your profile has.',
        'Uruguay Concursa listings sit in their own tab, sorted by closing date. Scrapers write a JSON feed, a Bun + Elysia API and a React 19 front end. User data lives in the browser, no account.',
      ],
      es: [
        'Todos los rubros de Uruguay, con filtros por rubro, departamento y jornada, marca de "sin experiencia", guardadas y descartadas.',
        'Recuerda lo que buscás (presencial, remoto o híbrido, nivel, jornada, rubros), destaca ofertas que coinciden y marca las que piden más nivel que el registrado en tu perfil.',
        'Los llamados de Uruguay Concursa van en una pestaña aparte, por fecha de cierre. Scrapers que escriben un JSON, API en Bun + Elysia y front en React 19. Los datos del usuario viven en el navegador, sin cuenta.',
      ],
    },
    milestones: [
      {
        when: '2026-08',
        title: { en: 'API and scrapers', es: 'API y scrapers' },
        detail: {
          en: 'Jobs and meta endpoints with filters and pagination, then a BuscoJobs scraper for every field.',
          es: 'Endpoints de ofertas y metadatos con filtros y paginado, y scraper de BuscoJobs para todos los rubros.',
        },
      },
      {
        when: '2026-09',
        title: { en: 'Uruguay Concursa and profiles', es: 'Uruguay Concursa y perfiles' },
        detail: {
          en: 'State listings by closing date, search preferences, profile, CV import and structured descriptions.',
          es: 'Llamados del Estado por fecha de cierre, preferencias de búsqueda, perfil, importación de CV y descripciones estructuradas.',
        },
      },
      {
        when: '2026-09',
        title: { en: 'Live', es: 'Publicado' },
        detail: {
          en: 'Brand, SEO metadata and previews, filters in the URL, API hardened and deployed.',
          es: 'Marca, metadatos y previews SEO, filtros en la URL, API asegurada y desplegada.',
        },
      },
    ],
    links: [{ label: 'Source', url: 'https://github.com/faku-org/jobit' }],
  },
]
