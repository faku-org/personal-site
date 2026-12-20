// ─── Travel stories ───
// What the travel overlay shows during a trip: the stop's own lines, then the latest milestone of
// each project on it. Plain data, so the same list can be prerendered.

import type { Locale } from '../i18n/types'
import { pick } from '../i18n/types'
import { stopProjects } from './stops-query'
import type { Stop } from './stops-data'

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
