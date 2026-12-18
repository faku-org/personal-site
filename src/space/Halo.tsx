import { useEffect, useId, useRef } from 'react'
import type { BodyId, ScreenCircle } from '@site/scene/api'
import { useScene } from './scene'

/** Gap between the limb and the ring, as a share of the body's radius (at least GAP_MIN px). */
const GAP = 0.06
const GAP_MIN = 10
/** Saturn's `r` is the planet alone: the ring sits outside its rings. */
const SATURN_RINGS = 2.4

function haloRadius(body: BodyId, c: ScreenCircle): number {
  if (body === 'saturno') return c.r * SATURN_RINGS
  return c.r + Math.max(GAP_MIN, c.r * GAP)
}

/**
 * The selection ring: one line of glass around the framed body. A faint hairline with edge darkening,
 * a specular highlight fixed toward the scene's light (upper right), and a few thicker arcs that turn
 * slowly with the ring, so the highlight flares as they pass through the light. It follows the
 * renderer's projection every frame (`bodyScreen`) and stands still under reduced motion.
 */
export default function Halo({ body }: { body: BodyId }) {
  const scene = useScene()
  const root = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const id = useId().replace(/:/g, '')

  useEffect(() => {
    const el = root.current
    const vb = svg.current
    if (!scene || !el || !vb) return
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
      const size = 2 * r
      el.style.translate = `${c.x - r}px ${c.y - r}px`
      el.style.width = `${size}px`
      el.style.height = `${size}px`
      // viewBox in CSS px: strokes keep their width at any radius.
      vb.setAttribute('viewBox', `0 0 ${size} ${size}`)
      el.style.setProperty('--halo-r', `${r}`)
      for (const circle of vb.querySelectorAll('circle')) {
        circle.setAttribute('cx', `${r}`)
        circle.setAttribute('cy', `${r}`)
        circle.setAttribute('r', `${Math.max(1, r - Number(circle.dataset.inset ?? 1))}`)
      }
      el.dataset.on = 'true'
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [scene, body])

  return (
    <div ref={root} className="halo" data-on="false" aria-hidden="true">
      <svg ref={svg} className="halo__svg" viewBox="0 0 2 2" fill="none">
        <defs>
          {/* Toward the light: bright at the upper right, gone by the lower left. */}
          <linearGradient id={`${id}-lit`} x1="0.86" y1="0.06" x2="0.18" y2="0.9">
            <stop offset="0" stopColor="#fff" stopOpacity="1" />
            <stop offset="0.38" stopColor="#fff" stopOpacity="0.32" />
            <stop offset="0.7" stopColor="#fff" stopOpacity="0.08" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.2" />
          </linearGradient>
          <mask id={`${id}-mask`} maskContentUnits="objectBoundingBox">
            <rect width="1" height="1" fill={`url(#${id}-lit)`} />
          </mask>
        </defs>
        {/* Edge darkening, just inside the line. */}
        <circle className="halo__shade" data-inset="2.4" cx="1" cy="1" r="1" />
        {/* The hairline itself. */}
        <circle className="halo__line" data-inset="1.2" cx="1" cy="1" r="1" />
        {/* Specular sheen and the turning arcs, both lit from the same side. */}
        <g mask={`url(#${id}-mask)`}>
          <circle className="halo__sheen" data-inset="1.2" cx="1" cy="1" r="1" />
          <g className="halo__spin">
            <circle className="halo__arcs" data-inset="1.2" cx="1" cy="1" r="1" pathLength={100} />
          </g>
        </g>
      </svg>
    </div>
  )
}
