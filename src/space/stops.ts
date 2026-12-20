import type { BodyId } from '@site/scene/api'
import { orgById, projects, type OrgId, type Project } from '../config'
import type { L } from '../i18n/types'

export * from './travel-stories'

// ─── The route through the system ───
// One stop per body. Every project lives on exactly one stop (tests/space.test.ts checks it).
// Mapping decided on feat/astro-base (src/data/stops.ts), kept as is.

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

export const isStopId = (v: string): v is BodyId => stops.some((s) => s.id === v)

/** Stops that no longer exist. The Pulsar was the Contact stop (#39): Contact now lives on the Sun. */
export const REMOVED_STOPS: readonly string[] = ['pulsar']
/** Anchors that meant "the contact": the removed stops' links, `/#contact`, `/#contacto`. */
const CONTACT_ANCHORS: ReadonlySet<string> = new Set([...REMOVED_STOPS, 'contact', 'contacto'])

/**
 * The stop a URL hash or wiki segment names, and whether it asked for the contact. A removed stop or a
 * contact anchor lands on the Sun with the contact visible.
 */
export function resolveStop(v: string): { body: BodyId; contact: boolean } | null {
  if (isStopId(v)) return { body: v, contact: false }
  return CONTACT_ANCHORS.has(v) ? { body: 'sol', contact: true } : null
}

export function stopIndex(id: BodyId): number {
  return stops.findIndex((s) => s.id === id)
}

/** Previous / next stop on the route, wrapping around. */
export function neighbour(id: BodyId, step: 1 | -1): BodyId {
  const i = stopIndex(id)
  return stops[(i + step + stops.length) % stops.length]!.id
}

export function projectById(id: string): Project {
  const project = projects.find((p) => p.id === id)
  if (!project) throw new Error(`[stops] unknown project "${id}"`)
  return project
}

export function stopProjects(stop: Stop): Project[] {
  return stop.projects.map(projectById)
}

export function stopForProject(projectId: string): Stop | undefined {
  return stops.find((s) => s.projects.includes(projectId))
}

export function stopOrgs(stop: Stop) {
  return stop.orgs.map((id) => orgById[id])
}
