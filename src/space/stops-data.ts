// The route through the system: one stop per body and its content mapping.
// Every project lives on exactly one stop (tests/space.test.ts checks it).
// Mapping decided on feat/astro-base (src/data/stops.ts), kept as is.
import type { BodyId } from '@site/scene/api'
import type { OrgId } from '../config'
import type { L } from '../i18n/types'

// ─── The route through the system ───

export type StopKind = 'home' | 'projects' | 'blog' | 'roadmap'

export interface Stop {
  id: BodyId
  /** The body in the scene. */
  body: L
  /** What the stop is about. */
  title: L
  kind: StopKind
  /** Orgs presented on this stop, in order. */
  orgs: readonly OrgId[]
  /** Projects shown on this stop, in order. */
  projects: readonly string[]
  /** Shown on the stop instead of each project's own status. */
  status?: 'paused'
  /** Satellites drawn around the body (Jupiter: the OhMy apps). */
  moons?: readonly string[]
  /** Lines shown during the trip, before the projects' milestones. */
  travel?: L<readonly string[]>
}

export const stops: readonly Stop[] = [
  {
    id: 'sol',
    body: { es: 'Sol', en: 'Sun' },
    title: { es: 'Inicio', en: 'Home' },
    kind: 'home',
    orgs: [],
    projects: [],
    travel: {
      es: ['Planetas, proyectos y notas: cada parada es una parte del trabajo.'],
      en: ['Planets, projects and notes: each stop is part of the work.'],
    },
  },
  {
    id: 'tierra',
    body: { es: 'Tierra', en: 'Earth' },
    title: { es: 'faku-org', en: 'faku-org' },
    kind: 'projects',
    orgs: ['faku-org'],
    projects: ['jobit', 'learnit', 'mindvault', 'searchit', 'cipher'],
  },
  {
    id: 'luna',
    body: { es: 'Luna', en: 'Moon' },
    title: { es: 'Blog', en: 'Blog' },
    kind: 'blog',
    orgs: [],
    projects: [],
    travel: {
      es: ['Notas del blog.'],
      en: ['Blog notes.'],
    },
  },
  {
    id: 'marte',
    body: { es: 'Marte', en: 'Mars' },
    title: { es: 'WeFaber', en: 'WeFaber' },
    kind: 'projects',
    // Talentum's repos live under the WeFaber org (see the WeFaber rebrand milestone).
    orgs: ['wefaber', 'talentum'],
    projects: ['wefaber', 'libraria', 'talentum'],
  },
  {
    id: 'jupiter',
    body: { es: 'Júpiter', en: 'Jupiter' },
    title: { es: 'OhMy', en: 'OhMy' },
    kind: 'projects',
    orgs: [],
    projects: ['ohmy'],
    moons: [
      'OhMyMail',
      'OhMyDocs',
      'OhMyGrid',
      'OhMyForms',
      'OhMyCharts',
      'OhMyGantt',
      'OhMyDiagrams',
    ],
  },
  {
    id: 'saturno',
    body: { es: 'Saturno', en: 'Saturn' },
    title: { es: 'Eternum', en: 'Eternum' },
    kind: 'projects',
    orgs: ['eternum'],
    projects: ['eternum', 'lux'],
  },
  {
    id: 'neptuno',
    body: { es: 'Neptuno', en: 'Neptune' },
    title: { es: 'Side projects', en: 'Side projects' },
    kind: 'projects',
    orgs: ['adastra', 'novum'],
    projects: ['adastra', 'novum'],
    status: 'paused',
  },
  {
    id: 'salto',
    body: { es: 'Salto', en: 'Jump' },
    title: { es: 'Roadmap', en: 'Roadmap' },
    kind: 'roadmap',
    orgs: [],
    projects: [],
    travel: {
      es: ['Lo que viene todavía no tiene planeta.'],
      en: ['What comes next does not have a planet yet.'],
    },
  },
]

export const stopById: Readonly<Record<BodyId, Stop>> = Object.fromEntries(
  stops.map((s) => [s.id, s]),
) as Readonly<Record<BodyId, Stop>>

/** First stop for a new visitor. */
export const START_STOP: BodyId = 'tierra'

/** Stops that no longer exist. The Pulsar was the Contact stop (#39): Contact now lives on the Sun. */
export const REMOVED_STOPS: readonly string[] = ['pulsar']
