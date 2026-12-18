import { useEffect, useState } from 'react'
import type { BodyId, ScreenCircle } from '@site/scene/api'
import { useScene } from './scene'

const PAD = 14

/**
 * The selection ring around the chosen body: the single active node (Faku `--active`), with its
 * label. It turns slowly while selected and stands still under reduced motion. Positioned from the
 * scene's `bodyScreenCircle` (an estimate until the renderer reports its projection).
 */
export default function Halo({ body, label }: { body: BodyId; label: string }) {
  const scene = useScene()
  const [circle, setCircle] = useState<ScreenCircle | null>(null)

  useEffect(() => {
    if (!scene) return
    let frame = 0
    // Follow the canvas while the inset transition (240 ms) and resizes settle.
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setCircle(scene.bodyScreenCircle(body)))
    }
    measure()
    const late = window.setTimeout(measure, 260)
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(late)
      window.removeEventListener('resize', measure)
    }
  }, [scene, body])

  if (!circle) return null
  const r = circle.r + PAD
  return (
    <div
      className="halo"
      style={{ left: circle.x - r, top: circle.y - r, width: r * 2, height: r * 2 }}
      aria-hidden="true"
    >
      <svg className="halo__ring" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="49" pathLength="100" />
      </svg>
      <span className="halo__label">{label}</span>
    </div>
  )
}
