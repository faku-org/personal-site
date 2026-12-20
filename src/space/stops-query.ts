// Route queries over the system stops: ids, neighbours, projects/orgs and URL resolution.
import type { BodyId } from '@site/scene/api'
import { orgById, projects, type Project } from '../config'
import { REMOVED_STOPS, stops, type Stop } from './stops-data'

export const isStopId = (v: string): v is BodyId => stops.some((s) => s.id === v)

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
