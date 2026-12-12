import { projects, type OrgId } from '../config.ts'
import type { L, Locale } from '../i18n/types.ts'

// ─── The journey ───
// The site is a route through space, one stop per page, walked with buttons (never infinite scroll).
// Each stop is a body; PR B paints it in WebGPU behind the page, keyed by `data-stop` on <html>.

export type StopId =
  | 'sol'
  | 'tierra'
  | 'luna'
  | 'marte'
  | 'jupiter'
  | 'saturno'
  | 'neptuno'
  | 'salto'
  | 'pulsar'

export interface Stop {
  id: StopId
  /** The body in the scene. */
  body: L
  /** What the page is about. */
  title: L
  /** Path segment per locale (empty for the home page). */
  slug: L
  /** Orgs presented on this stop, in order. */
  orgs: readonly OrgId[]
  /** Projects shown on this stop, in order. Every project lives on exactly one stop. */
  projects: readonly string[]
}

export const stops: readonly Stop[] = [
  {
    id: 'sol',
    body: { es: 'Sol', en: 'Sun' },
    title: { es: 'Inicio', en: 'Home' },
    slug: { es: '', en: '' },
    orgs: [],
    projects: [],
  },
  {
    id: 'tierra',
    body: { es: 'Tierra', en: 'Earth' },
    title: { es: 'Sobre mí', en: 'About' },
    slug: { es: 'sobre-mi', en: 'about' },
    // Home: who he is, and what he builds on his own (faku-org). JobIt and LearnIt lead.
    orgs: ['faku-org'],
    projects: ['jobit', 'learnit', 'mindvault', 'searchit', 'cipher'],
  },
  {
    id: 'luna',
    body: { es: 'Luna', en: 'Moon' },
    title: { es: 'Blog', en: 'Blog' },
    slug: { es: 'blog', en: 'blog' },
    orgs: [],
    projects: [],
  },
  {
    id: 'marte',
    body: { es: 'Marte', en: 'Mars' },
    title: { es: 'WeFaber', en: 'WeFaber' },
    slug: { es: 'wefaber', en: 'wefaber' },
    // Talentum's repos live under the WeFaber org (see the WeFaber rebrand milestone).
    orgs: ['wefaber', 'talentum'],
    projects: ['wefaber', 'libraria', 'talentum'],
  },
  {
    id: 'jupiter',
    body: { es: 'Júpiter', en: 'Jupiter' },
    title: { es: 'OhMy', en: 'OhMy' },
    slug: { es: 'ohmy', en: 'ohmy' },
    orgs: [],
    projects: ['ohmy'],
  },
  {
    id: 'saturno',
    body: { es: 'Saturno', en: 'Saturn' },
    title: { es: 'Eternum', en: 'Eternum' },
    slug: { es: 'eternum', en: 'eternum' },
    orgs: ['eternum'],
    projects: ['eternum', 'lux'],
  },
  {
    id: 'neptuno',
    body: { es: 'Neptuno', en: 'Neptune' },
    title: { es: 'En pausa', en: 'On hold' },
    slug: { es: 'en-pausa', en: 'on-hold' },
    orgs: ['adastra', 'novum'],
    projects: ['adastra', 'novum'],
  },
  {
    id: 'salto',
    body: { es: 'Salto', en: 'Jump' },
    title: { es: 'Roadmap', en: 'Roadmap' },
    slug: { es: 'roadmap', en: 'roadmap' },
    orgs: [],
    projects: [],
  },
  {
    id: 'pulsar',
    body: { es: 'Púlsar', en: 'Pulsar' },
    title: { es: 'Contacto', en: 'Contact' },
    slug: { es: 'contacto', en: 'contact' },
    orgs: [],
    projects: [],
  },
]

export const stopById: Readonly<Record<StopId, Stop>> = Object.fromEntries(
  stops.map((s) => [s.id, s]),
) as Readonly<Record<StopId, Stop>>

/** Site-relative URL with a trailing slash. `segments` are already locale-specific. */
export function localePath(locale: Locale, ...segments: string[]): string {
  const parts = [locale === 'en' ? 'en' : '', ...segments].filter(Boolean)
  return parts.length === 0 ? '/' : `/${parts.join('/')}/`
}

export function stopPath(id: StopId, locale: Locale): string {
  return localePath(locale, stopById[id].slug[locale])
}

export function stopIndex(id: StopId): number {
  return stops.findIndex((s) => s.id === id)
}

export function neighbours(id: StopId): { prev?: Stop; next?: Stop } {
  const i = stopIndex(id)
  return { prev: stops[i - 1], next: stops[i + 1] }
}

/** The stop a project is presented on. */
export function stopForProject(projectId: string): Stop | undefined {
  return stops.find((s) => s.projects.includes(projectId))
}

export function projectById(id: string) {
  const project = projects.find((p) => p.id === id)
  if (!project) throw new Error(`[stops] unknown project "${id}"`)
  return project
}

/** Status shown on a stop when the stop itself says more than the project's own status. */
export const stopStatusOverride: Partial<Record<StopId, 'paused'>> = { neptuno: 'paused' }
