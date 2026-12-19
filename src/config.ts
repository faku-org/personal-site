import type { L } from './i18n/types'

// ─── Site Configuration ───
// Content is authored per locale: `{ en: '…', es: '…' }`.
//
// Dates and stacks below were extracted from the actual repositories (first
// commit dates, READMEs, package.json, GitHub metadata), then corrected against
// Facundo's own account where the two disagreed. See docs/content-sources.md
// for the provenance of every entry.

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
  { label: 'X', url: 'https://x.com/faku_sys' },
  { label: 'Instagram', url: 'https://instagram.com/faku.sys' },
] as const

// ─── Orgs / Brands ───
// The umbrellas the work is organised under. Each project points at one via
// `org`, and the Orgs section explains what each is for.

export type OrgId =
  | 'fakusys'
  | 'faku-org'
  | 'wefaber'
  | 'eternum'
  | 'talentum'
  | 'novum'
  | 'adastra'

export interface Org {
  id: OrgId
  name: string
  url: string
  purpose: L
}

export const orgs: readonly Org[] = [
  {
    id: 'adastra',
    name: 'Ad Astra',
    url: 'https://github.com/adastra-org',
    purpose: {
      en: 'The FiveM roleplay server and the tools around it. First project, at 14.',
      es: 'El servidor de rol en FiveM y las herramientas alrededor. Primer proyecto, a los 14.',
    },
  },
  {
    id: 'fakusys',
    name: 'Personal Profile',
    url: 'https://github.com/fakusys',
    purpose: {
      en: 'Personal profile: UTU coursework and side projects.',
      es: 'Perfil personal: proyectos de UTU y experimentos sueltos.',
    },
  },
  {
    id: 'faku-org',
    name: 'faku-org',
    url: 'https://github.com/faku-org',
    purpose: {
      en: 'Personal projects tied to how I work. Ideas that do not have a sector or a commercial plan yet.',
      es: 'Proyectos personales alineados con mi forma de trabajar. Ideas que todavía no tienen sector ni plan comercial.',
    },
  },
  {
    id: 'wefaber',
    name: 'WeFaber',
    url: 'https://wefaber.net',
    purpose: {
      en: 'Software and applied AI studio. Own projects, including ones seeking investment.',
      es: 'Estudio de software e IA aplicada. Proyectos propios, incluidos los que buscan inversión.',
    },
  },
  {
    id: 'eternum',
    name: 'Eternum',
    url: 'https://eternum.lat',
    purpose: {
      en: 'Class team making software for students. Today: Lux and OhMy. Aiming to be a local reference in Uruguay.',
      es: 'Equipo de clase que hace software para estudiantes. Hoy: Lux y OhMy. Apunta a ser referente en Uruguay.',
    },
  },
  {
    id: 'talentum',
    name: 'Talentum',
    url: 'https://talentum.live',
    purpose: {
      en: 'Talent management for creators, speakers and presenters: resources, information and content.',
      es: 'Gestión de talento para creadores, oradores y presentadores: recursos, información y contenido.',
    },
  },
  {
    id: 'novum',
    name: 'Novum',
    url: 'https://github.com/novum-org',
    purpose: {
      en: 'A Minecraft server built on geopolitics: territory, economy and roleplay.',
      es: 'Servidor de Minecraft de geopolítica: territorio, economía y rol.',
    },
  },
]

/** Lookup for resolving a project's `org` to its record. */
export const orgById: Readonly<Record<OrgId, Org>> = Object.fromEntries(
  orgs.map((o) => [o.id, o]),
) as Readonly<Record<OrgId, Org>>

// ─── Eras ───
// `id` drives the CSS hook `.era--<id>`; adding one needs a rule in Timeline.css.

export type EraId = 'roots' | 'studio' | 'velocity'

export interface Era {
  id: EraId
  label: L
  range: string
  blurb: L
}

export const eras: readonly Era[] = [
  {
    id: 'roots',
    label: { en: 'Roots', es: 'Raíces' },
    range: '2021 — 2024',
    blurb: {
      en: 'Servers and communities with real players. Ad Astra was the only project in this era.',
      es: 'Servidores y comunidades con jugadores reales. Ad Astra fue el único proyecto de esta etapa.',
    },
  },
  {
    id: 'studio',
    label: { en: 'The Studio', es: 'El Estudio' },
    range: '2025',
    blurb: {
      en: 'The studio starts in 2025, and the work moves from running servers to building its own products.',
      es: 'El estudio arranca en 2025 y el trabajo pasa de gestionar servidores a construir productos propios.',
    },
  },
  {
    id: 'velocity',
    label: { en: 'Velocity', es: 'Velocidad' },
    range: '2026',
    blurb: {
      en: 'Eleven projects start in 2026, with JobIt live.',
      es: 'Once proyectos arrancan en 2026, con JobIt en producción.',
    },
  },
]

// ─── Projects ───

export type ProjectStatus = 'live' | 'building' | 'archived' | 'concept'

export interface Milestone {
  /** `YYYY-MM`, or a free label. Shown as-is. */
  when: string
  title: L
  detail: L
}

export interface ProjectLink {
  label: string
  url: string
}

export interface Project {
  id: string
  title: string
  url: string
  /**
   * `YYYY` or `YYYY-MM` — drives both the displayed year and the sort order.
   * A bare year sorts before any month within it, which is what you want when
   * only the year is known.
   */
  started: string
  era: EraId
  /** Which umbrella it lives under — see `orgs`. */
  org: OrgId
  status: ProjectStatus
  /** Short topic/tech keywords. Left untranslated: they are proper nouns. */
  tags: readonly string[]
  description: L
  role: L
  stack: readonly string[]
  story: L<readonly string[]>
  milestones: readonly Milestone[]
  links?: readonly ProjectLink[]
}

export const projects: readonly Project[] = [
  {
    id: 'adastra',
    title: 'Ad Astra',
    url: 'https://adastrarp.com',
    started: '2021', // Age 14 (born 2006-12-06). The astra repo came later, 2023-10-29.
    era: 'roots',
    org: 'adastra',
    status: 'live',
    tags: ['FiveM', 'Roleplay', 'Community', 'Live ops'],
    description: {
      en: 'FiveM roleplay server with hand-written story. Live since 2021.',
      es: 'Servidor de rol en FiveM con historia escrita a mano. Activo desde 2021.',
    },
    role: { en: 'Founder and developer', es: 'Fundador y desarrollador' },
    stack: ['FiveM', 'Lua', 'Tauri'],
    story: {
      en: [
        'My first project. I started at 14 because the roleplay servers I played lacked the mechanics and community I wanted.',
        'I learned to program on my own: I did not know what a variable was or how a script ran.',
        'Beyond code: economy, UI, bugs and launches, with players in the world. Running since 2021.',
        'Still active. The next chapter depends on Project ROMA (roleplay on GTA VI) or FiveM Enhanced settling down.',
      ],
      es: [
        'Mi primer proyecto. Empecé a los 14 porque los servidores de rol que jugaba no tenían las mecánicas ni la comunidad que buscaba.',
        'Aprendí a programar por mi cuenta: no sabía qué era una variable ni cómo se ejecutaba un script.',
        'Además del código: economía, interfaz, bugs y lanzamientos, con jugadores dentro del mundo. Sigo en él desde 2021.',
        'Sigue activo. El próximo capítulo depende de Project ROMA (rol en GTA VI) o de que FiveM Enhanced se estabilice.',
      ],
    },
    milestones: [
      {
        when: '2023',
        title: { en: 'Source repository', es: 'Repositorio propio' },
        detail: {
          en: 'The server source landed in its own repository two years after the project started.',
          es: 'El código del servidor llegó a su repositorio dos años después de arrancar.',
        },
      },
      {
        when: '2026',
        title: { en: 'Own tooling', es: 'Herramientas propias' },
        detail: {
          en: 'A site, CodeWalker and AstraMapper, a port of CodeWalker to Tauri v2.',
          es: 'Un sitio, CodeWalker y AstraMapper, un port de CodeWalker a Tauri v2.',
        },
      },
    ],
  },
  {
    id: 'talentum',
    title: 'Talentum',
    url: 'https://talentum.live',
    started: '2026-05', // wefaber/talentum-site 2026-05-07; wefaber/talentum 2026-06-10.
    era: 'velocity',
    org: 'talentum',
    status: 'live',
    tags: ['Creators', 'Streaming', 'Branding', 'Public speaking'],
    description: {
      en: 'Talent management for creators, speakers and presenters.',
      es: 'Gestión de talento para creadores, oradores y presentadores.',
    },
    role: { en: 'Founder', es: 'Fundador' },
    stack: ['Brand', 'Social', 'Ops'],
    story: {
      en: [
        'Helps streamers and creators grow: professional image, content and funding for specific projects such as events or equipment.',
        'The first goal was measurable: three creators, at least 20% growth, and learning marketing, social, design and management along the way.',
        'Targets IRL and gaming creators, and anyone in front of an audience. Slots, adult content and unregulated casinos are excluded.',
        'Stream Panel is the first tool. The structure is ready; it is waiting on creators.',
      ],
      es: [
        'Ayuda a streamers y creadores a crecer: imagen profesional, contenido y fondos para proyectos puntuales como eventos o equipamiento.',
        'La primera meta fue medible: tres creadores, 20% de crecimiento mínimo y aprender marketing, redes, diseño y gestión en el proceso.',
        'Apunta a creadores IRL y de juegos, y a cualquiera que se exponga ante una audiencia. Slots, contenido adulto y casinos sin regular quedan afuera.',
        'Stream Panel es la primera herramienta. La estructura está lista; faltan creadores.',
      ],
    },
    milestones: [
      {
        when: 'First 3 months',
        title: { en: 'Three creators, +20%', es: 'Tres creadores, +20%' },
        detail: {
          en: 'Opening goal: three creators, each growing at least 20%.',
          es: 'Meta inicial: tres creadores, cada uno con al menos 20% de crecimiento.',
        },
      },
      {
        when: 'Year one',
        title: { en: 'Tiered management', es: 'Gestión por niveles' },
        detail: {
          en: 'Tiered creator management with a partner and automation for engagement and advice.',
          es: 'Gestión de creadores por niveles con un socio y automatización de engagement y consejos.',
        },
      },
    ],
  },
  {
    id: 'wefaber',
    title: 'WeFaber',
    url: 'https://wefaber.net',
    started: '2025-07', // Studio website first commit 2025-07-26.
    era: 'studio',
    org: 'wefaber',
    status: 'live',
    tags: ['Studio', 'Applied AI', 'React', 'Product'],
    description: {
      en: 'Software and applied AI studio in Uruguay. Own products.',
      es: 'Estudio de software e IA aplicada en Uruguay. Productos propios.',
    },
    role: { en: 'Founder', es: 'Fundador' },
    stack: ['Bun', 'Elysia', 'React 19', 'TypeScript', 'TailwindCSS'],
    story: {
      en: [
        'WeFaber started in July 2025. Across its first ten months the studio website took 72 commits.',
        "Eternum, Talentum, Lux, Libraria and Novum's first site sit under it. It also holds projects seeking investment.",
      ],
      es: [
        'WeFaber arrancó en julio de 2025. En sus primeros diez meses, la web del estudio sumó 72 commits.',
        'Eternum, Talentum, Lux, Libraria y el primer sitio de Novum están bajo su paraguas. También concentra los proyectos que buscan inversión.',
      ],
    },
    milestones: [
      {
        when: '2025-07',
        title: { en: 'The studio starts', es: 'Arranque del estudio' },
        detail: {
          en: 'First commit on the studio website.',
          es: 'Primer commit de la web del estudio.',
        },
      },
    ],
  },
  {
    id: 'novum',
    title: 'Novum',
    url: 'https://github.com/novum-org',
    started: '2026-04', // wefaber/novum-site 2026-04-06; novum-org/novum 2026-05-31.
    era: 'velocity',
    org: 'novum',
    status: 'building',
    tags: ['Minecraft', 'Geopolitics', 'Towny', 'Roleplay', 'Economy'],
    description: {
      en: 'Minecraft server about geopolitics: territory, economy and roleplay.',
      es: 'Servidor de Minecraft de geopolítica: territorio, economía y rol.',
    },
    role: { en: 'Founder and author of the charter', es: 'Fundador y autor de la carta orgánica' },
    stack: ['Minecraft', 'Towny', 'Java'],
    story: {
      en: [
        'Territory escalates from camps to colonies, cities, nations and blocs, with invasions, wars and a balance of power.',
        'Economy with its own currencies, activities, businesses, treaties and sanctions. RPG layer with skills, user quests, clans and reputation.',
        'Specified before built. The charter defines and justifies design, staff and marketing decisions.',
      ],
      es: [
        'Territorio que escala de campamentos a colonias, ciudades, naciones y bloques, con invasiones, guerras y balance de poder.',
        'Economía con monedas propias, actividades, negocios, tratados y sanciones. Capa RPG con habilidades, quests de usuarios, clanes y reputación.',
        'Se especifica antes de construirse. La carta orgánica define y fundamenta las decisiones de diseño, staff y marketing.',
      ],
    },
    milestones: [
      {
        when: '2026-04',
        title: { en: 'Site before server', es: 'Sitio antes que servidor' },
        detail: {
          en: 'Novum starts as a site, before any server work.',
          es: 'Novum aparece primero como sitio, antes del trabajo del servidor.',
        },
      },
      {
        when: '2026-08',
        title: { en: 'The charter', es: 'La carta orgánica' },
        detail: {
          en: 'Founding document: economy, roleplay, RPG, territory, geopolitics, environment, lore, Alpha, Beta and V1 roadmap, and how it sustains itself.',
          es: 'Documento fundacional: economía, rol, RPG, territorio, geopolítica, entorno y lore, roadmap Alfa, Beta y V1 y cómo se sostiene.',
        },
      },
    ],
  },
  {
    id: 'eternum',
    title: 'Eternum',
    url: 'https://eternum.lat',
    started: '2026-01', // Founded early 2026; the first repos land in April.
    era: 'velocity',
    org: 'eternum',
    status: 'live',
    tags: ['Student tools', 'EdTech', 'Uruguay', 'Team'],
    description: {
      en: 'Class team making software for students. Today: Lux and OhMy.',
      es: 'Equipo de clase que hace software para estudiantes. Hoy: Lux y OhMy.',
    },
    role: { en: 'Founder', es: 'Fundador' },
    stack: ['React 19', 'TypeScript', 'Bun'],
    story: {
      en: [
        'Class team focused on software for students. The goal is to become a local reference in Uruguay with tools, resources, papers and books.',
        "Started as a static HTML and CSS mockup for ITI CETP's computer labs, with no JavaScript or backend. Lux came from it.",
        'Alumnus runs internally. OhMy came from the same goal: tools for students.',
      ],
      es: [
        'Equipo de clase enfocado en software para estudiantes. El objetivo es ser referente en Uruguay con herramientas, recursos, papers y libros.',
        'Empezó como mockup estático en HTML y CSS para los laboratorios del ITI CETP, sin JavaScript ni backend. De ahí salió Lux.',
        'Alumnus corre internamente. OhMy salió del mismo objetivo: herramientas para estudiantes.',
      ],
    },
    milestones: [
      {
        when: '2026-04',
        title: { en: 'The SGRSI mockup', es: 'El mockup del SGRSI' },
        detail: {
          en: 'Static frontend in semantic HTML5 and hand-written CSS covering inventory, tickets, loans, requests and the lab sheet.',
          es: 'Frontend estático en HTML5 semántico y CSS a mano con inventario, tickets, préstamos, solicitudes y planilla de laboratorio.',
        },
      },
      {
        when: '2026-04',
        title: { en: 'Site and first tool', es: 'Sitio y primera herramienta' },
        detail: {
          en: 'The team site goes up four days after the mockup; the first OhMy tool, five days later.',
          es: 'El sitio del equipo sale cuatro días después del mockup; la primera herramienta de OhMy, cinco días más tarde.',
        },
      },
    ],
  },
  {
    id: 'mindvault',
    title: 'MindVault',
    url: 'https://github.com/faku-org/mindvault',
    started: '2026-05',
    era: 'velocity',
    org: 'faku-org',
    status: 'building',
    tags: ['Knowledge graph', 'TypeScript', 'AI agents', 'Versioning'],
    description: {
      en: 'Knowledge graph with typed memories and append-only versioning, built to work alongside AI agents.',
      es: 'Grafo de conocimiento con memorias tipadas y versionado append-only, pensado para trabajar junto a agentes de IA.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: ['TypeScript', 'Bun'],
    story: {
      en: [
        'Each entry is typed and versioned without overwriting anything.',
        'Phase one is the Raw Vault: getting knowledge out of your head and into a structure.',
        'The longest-running build in the timeline: opened in May, last push in September.',
      ],
      es: [
        'Cada entrada tiene tipo y se versiona sin sobrescribir nada.',
        'La fase uno es la Bóveda Cruda: sacar conocimiento de la cabeza y estructurarlo.',
        'Es el desarrollo más largo de la línea de tiempo: abierto en mayo, con el último push en septiembre.',
      ],
    },
    milestones: [
      {
        when: '2026-05',
        title: { en: 'Phase 1: Raw Vault', es: 'Fase 1: Bóveda Cruda' },
        detail: {
          en: 'Capture knowledge as typed, versioned entries.',
          es: 'Capturar conocimiento como entradas tipadas y versionadas.',
        },
      },
      {
        when: '2026-09',
        title: { en: 'Still in build', es: 'Sigue en desarrollo' },
        detail: {
          en: 'Four months of continuous work. The longest-running project in the timeline.',
          es: 'Cuatro meses de trabajo continuo. El proyecto más largo de la línea de tiempo.',
        },
      },
    ],
    links: [{ label: 'Source', url: 'https://github.com/faku-org/mindvault' }],
  },
  {
    id: 'cipher',
    title: 'Cipher',
    url: 'https://github.com/faku-org/cipher',
    started: '2026-05',
    era: 'velocity',
    org: 'faku-org',
    status: 'concept',
    tags: ['E2E encryption', 'Zero data', 'TypeScript', 'Proof of concept'],
    description: {
      en: 'End-to-end encrypted messaging and file sharing, with no data kept on the server. Proof of concept.',
      es: 'Mensajería y archivos cifrados extremo a extremo, sin datos retenidos en el servidor. Prueba de concepto.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: ['TypeScript', 'Web Crypto API'],
    story: {
      en: [
        'A proof of concept built and closed in two days to test the idea, not to ship a product. Untouched since.',
      ],
      es: [
        'Prueba de concepto hecha y cerrada en dos días para ver si la idea funcionaba, no para ser producto. No se tocó más.',
      ],
    },
    milestones: [
      {
        when: '2026-05',
        title: { en: 'Two days', es: 'Dos días' },
        detail: {
          en: 'The whole proof of concept, in one weekend.',
          es: 'La prueba de concepto completa, en un fin de semana.',
        },
      },
    ],
    links: [{ label: 'Source', url: 'https://github.com/faku-org/cipher' }],
  },
  {
    id: 'ohmy',
    title: 'OhMy',
    url: 'https://ohmy.lat',
    started: '2026-04', // ohmymail 2026-04-23 was the first tool in the suite.
    era: 'velocity',
    org: 'eternum',
    status: 'live',
    tags: ['Browser-only', 'No account', 'React 19', 'Suite'],
    description: {
      en: "Eternum's tool suite: mail, docs, grids, forms, charts, gantt and diagrams. Browser-only, no account.",
      es: 'Suite de herramientas de Eternum: mail, docs, grillas, formularios, gráficos, gantt y diagramas. Corre en el navegador, sin cuenta.',
    },
    role: { en: 'Sole developer', es: 'Desarrollador único' },
    stack: ['React 19', 'TypeScript', 'Vite'],
    story: {
      en: [
        'Small tools, one job each, running entirely in the browser: no account and no server holding your data.',
        'The diagram editor builds UML 2.5 use-case diagrams with a live validation checklist.',
      ],
      es: [
        'Herramientas chicas, una cosa cada una, que corren enteras en el navegador: sin cuenta y sin servidor con tus datos.',
        'El editor de diagramas hace casos de uso UML 2.5 con checklist de validación en vivo.',
      ],
    },
    milestones: [
      {
        when: '2026-04',
        title: { en: 'OhMyMail, Docs and Grid', es: 'OhMyMail, Docs y Grid' },
        detail: {
          en: 'Mail first; docs and grids three days later, forms the next day and charts the following week.',
          es: 'Mail primero; docs y grillas tres días después, formularios al día siguiente y gráficos la semana siguiente.',
        },
      },
      {
        when: '2026-05',
        title: { en: 'OhMyGantt', es: 'OhMyGantt' },
        detail: {
          en: 'Project scheduling joins the suite.',
          es: 'Se suma la planificación de proyectos.',
        },
      },
      {
        when: '2026-08',
        title: { en: 'OhMyDiagrams', es: 'OhMyDiagrams' },
        detail: {
          en: 'UML 2.5 use-case editor with live validation: 24 commits in three days.',
          es: 'Editor de casos de uso UML 2.5 con validación en vivo: 24 commits en tres días.',
        },
      },
    ],
  },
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

// ─── Background / Story ───

export const background = {
  heading: {
    en: 'How I got here',
    es: 'Cómo llegué acá',
  } satisfies L,
  paragraphs: {
    en: [
      'I started programming at 14 because the roleplay servers I played did not have what I wanted. Building Ad Astra meant learning from scratch what a variable was, how it works and how a script runs, on my own.',
      'That is still the pattern: find what is missing, learn the tools and build it for whoever will use it. Today I focus on tools for young people.',
    ],
    es: [
      'Empecé a programar a los 14 porque los servidores de rol que jugaba no tenían lo que buscaba. Hacer Ad Astra significó aprender de cero qué era una variable, cómo funciona y cómo se ejecuta un script, por mi cuenta.',
      'Ese es el patrón que sigo: detectar lo que falta, aprender las herramientas y construirlo para quien lo va a usar. Hoy me enfoco en herramientas para gente joven.',
    ],
  } satisfies L<readonly string[]>,
  stats: [
    { value: '14', label: { en: 'Started coding at', es: 'Edad al empezar' } satisfies L },
    {
      value: String(projects.filter((p) => p.status === 'live' || p.status === 'building').length),
      label: { en: 'Active projects', es: 'Proyectos activos' } satisfies L,
    },
    { value: 'Uruguay', label: { en: 'Based in', es: 'Ubicación' } satisfies L },
  ],
} as const
