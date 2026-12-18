import type { BodyId } from '@site/scene/api'
import { orgById, projects, type OrgId, type Project } from '../config'
import type { L, Locale } from '../i18n/types'
import { pick } from '../i18n/types'

// ─── The route through the system ───
// One stop per body. Every project lives on exactly one stop (tests/space.test.ts checks it).
// Mapping decided on feat/astro-base (src/data/stops.ts), kept as is.

export type StopKind = 'home' | 'projects' | 'blog' | 'roadmap' | 'contact'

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
      es: ['Todo lo que sigue gira alrededor de una idea: herramientas buenas para gente real.'],
      en: ['Everything that follows orbits one idea: good tools for real people.'],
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
      es: ['Notas sobre construir cosas: arquitectura, diseño y lo que sale mal.'],
      en: ['Notes on building things: architecture, design and what goes wrong.'],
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
    title: { es: 'En pausa', en: 'On hold' },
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
  {
    id: 'pulsar',
    body: { es: 'Púlsar', en: 'Pulsar' },
    title: { es: 'Contacto', en: 'Contact' },
    kind: 'contact',
    orgs: [],
    projects: [],
    travel: {
      es: [
        'Un púlsar repite la misma señal cada 1,25 segundos. Para hablar conmigo alcanza un mail.',
      ],
      en: [
        'A pulsar repeats the same signal every 1.25 seconds. To reach me, one email is enough.',
      ],
    },
  },
]

export const stopById: Readonly<Record<BodyId, Stop>> = Object.fromEntries(
  stops.map((s) => [s.id, s]),
) as Readonly<Record<BodyId, Stop>>

/** First stop for a new visitor. */
export const START_STOP: BodyId = 'tierra'

export const isStopId = (v: string): v is BodyId => stops.some((s) => s.id === v)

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

// ─── Travel stories ───
// What the travel overlay shows during a trip: the stop's own lines, then the latest milestone of
// each project on it. Plain data, so the same list can be prerendered.

export interface TravelStory {
  /** Project and date, or empty for the stop's own lines. */
  source: string
  title: string
  text: string
}

export function travelStories(stop: Stop, locale: Locale, max = 4): TravelStory[] {
  const out: TravelStory[] = []
  for (const line of stop.travel ? pick(stop.travel, locale) : []) {
    out.push({ source: '', title: pick(stop.title, locale), text: line })
  }
  for (const p of stopProjects(stop)) {
    const m = p.milestones[p.milestones.length - 1]
    if (!m) continue
    out.push({
      source: `${p.title} · ${m.when}`,
      title: pick(m.title, locale),
      text: pick(m.detail, locale),
    })
  }
  return out.slice(0, max)
}
