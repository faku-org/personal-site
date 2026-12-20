import type { L } from '../i18n/types'

// Shared content types for the site's portfolio data.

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

export type EraId = 'roots' | 'studio' | 'velocity'

export interface Era {
  id: EraId
  label: L
  range: string
  blurb: L
}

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
