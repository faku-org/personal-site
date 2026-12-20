import type { BodyId } from '@site/scene/api'
import { useLocale } from '../i18n/useLocale'
import { InfoIcon, MapIcon } from './icons'
import { START_STOP, stops } from './stops'
import { s } from './strings'
import { ICON_SM } from './icon'

interface RouteLegendProps {
  current: BodyId
  traveling: boolean
  mapMode: boolean
  /** "Empezá acá" on the first stop, for a new visitor on the map. */
  startHint: boolean
  hidden: boolean
  onTravel: (to: BodyId) => void
  onMap: () => void
  /** Re-open the introduction (what the site is, how to move around). */
  onIntro: () => void
  /** A stop hovered or focused (null when it leaves): the map rings that body. */
  onHighlight: (body: BodyId | null) => void
}

/**
 * The route through the system: every stop, in order, as a button that travels there. It is the
 * keyboard and screen-reader way to move (the canvas pick is the pointer shortcut). Drawn as the route
 * itself: one hairline with a mark per stop. Desktop: an index at the lower left. Phone: a strip along
 * the bottom.
 */
export default function RouteLegend({
  current,
  traveling,
  mapMode,
  startHint,
  hidden,
  onTravel,
  onMap,
  onIntro,
  onHighlight,
}: RouteLegendProps) {
  const { t } = useLocale()
  return (
    <nav id="space-route" className="route" aria-label={t(s.routeNav)} hidden={hidden}>
      <div className="route__head">
        <h2 className="route__title">{t(s.routeLabel)}</h2>
        <button
          type="button"
          className="btn btn--quiet btn--small btn--icon glass route__intro"
          onClick={onIntro}
          aria-label={t(s.introOpen)}
          title={t(s.introOpen)}
          aria-haspopup="dialog"
        >
          <InfoIcon size={ICON_SM} />
        </button>
        <button
          type="button"
          className="btn btn--quiet btn--small glass"
          aria-pressed={mapMode}
          onClick={onMap}
          disabled={traveling}
        >
          <MapIcon size={ICON_SM} />
          <span>{t(s.map)}</span>
        </button>
      </div>
      {mapMode && <p className="route__hint">{t(s.mapHint)}</p>}
      <ol className="route__list">
        {stops.map((stop) => {
          const here = stop.id === current && !mapMode
          const start = startHint && stop.id === START_STOP
          return (
            <li key={stop.id} className="route__item">
              <button
                type="button"
                className="route__stop"
                data-here={here || undefined}
                data-start={start || undefined}
                aria-current={here ? 'location' : undefined}
                aria-label={`${t(s.travelTo)(t(stop.body))}: ${t(stop.title)}${start ? `. ${t(s.startHere)}` : ''}`}
                onClick={() => onTravel(stop.id)}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') onHighlight(stop.id)
                }}
                onPointerLeave={() => onHighlight(null)}
                onFocus={(e) => {
                  // Keyboard focus only: a clicked stop keeps focus after the trip, not the ring.
                  if (e.currentTarget.matches(':focus-visible')) onHighlight(stop.id)
                }}
                onBlur={() => onHighlight(null)}
              >
                <span className="route__mark" aria-hidden="true" />
                <span className="route__body">{t(stop.body)}</span>
                <span className="route__what">{t(stop.title)}</span>
                {start && <span className="route__start">{t(s.startHere)}</span>}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
