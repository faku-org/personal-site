import { useEffect, useRef } from 'react'
import type { BodyId } from '@site/scene/api'
import { useLocale } from '../i18n/useLocale'
import { useScene } from './scene'
import { stops } from './stops'

/**
 * Labels under every body of the system map. Positions come from the controller's map layout
 * (`bodyScreenCircle`) every frame, so hit circles, shader discs and labels always agree.
 * Decorative: the route legend is the keyboard / screen-reader way to travel.
 */
export default function MapLabels({ active, current }: { active: boolean; current: BodyId }) {
  const scene = useScene()
  const { t } = useLocale()
  const refs = useRef(new Map<BodyId, HTMLSpanElement>())

  useEffect(() => {
    if (!active || !scene) return
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      for (const st of stops) {
        const el = refs.current.get(st.id)
        if (!el) continue
        const c = scene.bodyScreenCircle(st.id)
        if (!c) {
          if (el.dataset.on !== 'false') el.dataset.on = 'false'
          continue
        }
        el.dataset.on = 'true'
        el.style.transform = `translate(${c.x.toFixed(1)}px, ${(c.y + c.r).toFixed(1)}px) translate(-50%, 10px)`
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [active, scene])

  return (
    <div className="map-labels" data-on={active ? 'true' : 'false'} aria-hidden="true">
      {stops.map((st) => (
        <span
          key={st.id}
          ref={(el) => {
            if (el) refs.current.set(st.id, el)
            else refs.current.delete(st.id)
          }}
          className="map-label"
          data-current={st.id === current || undefined}
          data-on="false"
        >
          {t(st.body)}
        </span>
      ))}
    </div>
  )
}
