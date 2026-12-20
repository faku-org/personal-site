import type { Org, OrgId } from './types'

// ─── Orgs / Brands ───
// The umbrellas the work is organised under. Each project points at one via
// `org`, and the Orgs section explains what each is for.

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
