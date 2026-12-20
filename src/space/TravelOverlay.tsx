import { useLocale } from '../i18n/useLocale'
import { SkipIcon } from './icons'
import type { Trip } from './scene-view'
import { stopById, travelStories } from './stops'
import { s } from './strings'
import { ICON_SM } from './icon'

const STORY_MIN_MS = 1500

/**
 * During a trip: where the ship is going and one story of the destination. The story is fixed when
 * the trip starts (no rotating cards, no repeated entrance animation): a 6.5 s jump is too short to
 * read two texts anyway. Short trips (fade, skip-travel) only get the destination line.
 */
export default function TravelOverlay({ trip, onSkip }: { trip: Trip | null; onSkip: () => void }) {
  const { locale, t } = useLocale()
  // A move-in on a body from the map is the camera itself: no overlay over it.
  if (!trip || trip.mode === 'fly') return null
  const stop = stopById[trip.to]
  const long = trip.durationMs >= STORY_MIN_MS
  const story = long ? travelStories(stop, locale, 1)[0] : undefined

  return (
    <section className="travel" aria-live="polite" aria-atomic="false">
      <p className="travel__where">
        <span className="travel__label">
          {trip.arrival ? t(s.arriving) : t(s.traveling)(t(stop.body))}
          {trip.arrival ? null : <span className="travel__what"> · {t(stop.title)}</span>}
        </span>
      </p>
      {story && (
        <article key={trip.startedAt} className="travel__story">
          {story.source && <p className="travel__source">{story.source}</p>}
          <h2 className="travel__title">{story.title}</h2>
          <p className="travel__text">{story.text}</p>
        </article>
      )}
      {long && (
        <button type="button" className="btn btn--small glass" onClick={onSkip}>
          <SkipIcon size={ICON_SM} />
          <span>{t(s.skipTrip)}</span>
        </button>
      )}
    </section>
  )
}
