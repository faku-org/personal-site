import { useEffect, useState } from 'react'
import { useLocale } from '../i18n/useLocale'
import { SkipIcon } from './icons'
import type { Trip } from './scene'
import { stopById, travelStories } from './stops'
import { s } from './strings'

const STORY_MS = 2600
const MIN_TRIP_MS = 1500

/**
 * During a trip: where the ship is going and, one at a time, the stories of the destination. Short
 * trips (fade, skip-travel) only get the destination line.
 */
export default function TravelOverlay({ trip, onSkip }: { trip: Trip | null; onSkip: () => void }) {
  const { locale, t } = useLocale()
  const [now, setNow] = useState(() => performance.now())

  useEffect(() => {
    if (!trip || trip.durationMs < MIN_TRIP_MS) return
    const id = window.setInterval(() => setNow(performance.now()), 250)
    return () => window.clearInterval(id)
  }, [trip])

  if (!trip) return null
  const stop = stopById[trip.to]
  const long = trip.durationMs >= MIN_TRIP_MS
  const stories = long ? travelStories(stop, locale) : []
  const index = Math.max(0, Math.floor((now - trip.startedAt) / STORY_MS))
  const story = stories.length ? stories[Math.min(index, stories.length - 1)] : undefined

  return (
    <section className="travel" aria-live="polite" aria-atomic="false">
      <p className="travel__where">
        <span className="travel__label">
          {trip.arrival ? t(s.arriving) : t(s.traveling)(t(stop.body))}
          {!trip.arrival && <span className="travel__what"> · {t(stop.title)}</span>}
        </span>
      </p>
      {story && (
        <article key={`${trip.startedAt}-${index}`} className="travel__story">
          {story.source && <p className="travel__source">{story.source}</p>}
          <h2 className="travel__title">{story.title}</h2>
          <p className="travel__text">{story.text}</p>
        </article>
      )}
      {long && (
        <button type="button" className="btn btn--small glass" onClick={onSkip}>
          <SkipIcon size={16} />
          <span>{t(s.skipTrip)}</span>
        </button>
      )}
    </section>
  )
}
