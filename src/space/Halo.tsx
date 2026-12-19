import { useEffect, useRef } from 'react'
import type { BodyId, ScreenCircle } from '@site/scene/api'
import { useScene } from './scene'

/** Gap between the limb and the ring, as a share of the body's radius (at least GAP_MIN px). */
const GAP = 0.05
const GAP_MIN = 10
/** Saturn's `r` is the planet alone: the ring sits outside its rings. */
const SATURN_RINGS = 2.4

function haloRadius(body: BodyId, c: ScreenCircle): number {
  if (body === 'saturno') return c.r * SATURN_RINGS
  return c.r + Math.max(GAP_MIN, c.r * GAP)
}

/**
 * The selection ring: one thin line of glass around the framed body. Layers, all drawn as 1 px rings
 * (see DESIGN.md, "Glass recipe"): a faint base line, a dark refraction line just inside it, a steady
 * sheen toward the scene's light, and a specular highlight that travels round the ring. It follows the
 * renderer's projection every frame (`bodyScreen`, CSS px) and stands still under reduced motion, with
 * the highlight parked at the light.
 */
export default function Halo({ body }: { body: BodyId }) {
  const scene = useScene()
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = root.current
    if (!scene || !el) return
    let frame = 0
    let last = ''
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const c = scene.bodyScreen()
      if (!c) {
        if (last !== 'off') el.dataset.on = 'false'
        last = 'off'
        return
      }
      const r = haloRadius(body, c)
      const key = `${c.x.toFixed(1)} ${c.y.toFixed(1)} ${r.toFixed(1)}`
      if (key === last) return
      last = key
      el.style.translate = `${(c.x - r).toFixed(2)}px ${(c.y - r).toFixed(2)}px`
      el.style.width = el.style.height = `${(2 * r).toFixed(2)}px`
      el.dataset.on = 'true'
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [scene, body])

  return (
    <div className="halo-layer" aria-hidden="true">
      <div ref={root} className="halo" data-on="false">
        <span className="halo__ring halo__base" />
        <span className="halo__ring halo__shade" />
        <span className="halo__ring halo__lit" />
        <span className="halo__ring halo__sweep" />
      </div>
    </div>
  )
}
