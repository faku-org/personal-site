import type { Project } from './types'

// ─── Projects (early eras) ───

export const projectsEarly: readonly Project[] = [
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
]
