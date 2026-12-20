import { projectsEarly } from './projects-early'
import { projectsLate } from './projects-late'
import type { Project } from './types'

// All projects, grouped by era in the order they appear on the timeline.
export const projects: readonly Project[] = [...projectsEarly, ...projectsLate]
