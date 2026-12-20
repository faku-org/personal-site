import { useEffect, useRef, type RefObject } from 'react'
import type { BodyId, SceneController } from '@site/scene/api'
import { useLocale } from '../i18n/useLocale'
import { useScene } from './scene'
import { stops, type Stop } from './stops'

/** Space the map's selection / hover rings take around a disc (map.wgsl ringCover), plus a gap. */
const ringClearance = (r: number) => Math.max(7, Math.min(r * 0.2, 18)) * 1.7 + 4
/** Luna sits just above Earth on the map: its label goes above it, clear of Earth's. */
const LABEL_ABOVE: ReadonlySet<BodyId> = new Set(['luna'])
// Luna only shows close to Earth, like its disc in the shader (scene/src/api/adapter.ts).
const nearEarth = (b: BodyId | null) => b === 'tierra' || b === 'luna'

type LabelRefs = RefObject<Map<BodyId, HTMLSpanElement>>

function placeLabels(scene: SceneController, refs: LabelRefs) {
  for (const st of stops) {
    const el = refs.current.get(st.id)
    if (!el) continue
    const c = scene.bodyScreenCircle(st.id)
    if (!c) {
      el.dataset.on = 'false'
      continue
    }
    el.dataset.on = 'true'
    const gap = c.r + ringClearance(c.r)
    let x = c.x
    let y = c.y + gap
    let shift = 'translate(-50%, 0)'
    if (LABEL_ABOVE.has(st.id)) {
      y = c.y - gap
      shift = 'translate(-50%, -100%)'
    } else if (c.x + c.r * 0.3 > window.innerWidth) {
      // A body centred past the right edge (the giant Sun): label off its lower-left limb.
      x = c.x - gap * 0.72
      y = c.y + gap * 0.72
      shift = 'translate(-100%, 0)'
    }
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${shift}`
  }
}

/** Positions: once now, then on every resize of the canvas and while the portrait map pans. */
function attachLabelPositioning(scene: SceneController, refs: LabelRefs) {
  const place = () => placeLabels(scene, refs)
  place()
  const canvas = document.querySelector<HTMLCanvasElement>('.scene-stage__canvas')
  const ro = new ResizeObserver(place)
  if (canvas) ro.observe(canvas)
  window.addEventListener('resize', place)
  let frame = 0
  const off = scene.on((e) => {
    if (e.type !== 'map-pan' || frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      place()
    })
  })
  return () => {
    off()
    cancelAnimationFrame(frame)
    ro.disconnect()
    window.removeEventListener('resize', place)
  }
}

/** Hit-test the map under a mouse / pen and show a pointer cursor over bodies. */
function attachHover(
  scene: SceneController,
  canvas: HTMLCanvasElement,
  hoverRef: RefObject<BodyId | null>,
  onHover: (body: BodyId | null) => void,
) {
  const set = (b: BodyId | null) => {
    if (b === hoverRef.current) return
    hoverRef.current = b
    canvas.style.cursor = b ? 'pointer' : ''
    onHover(b)
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    set(e.target === canvas ? scene.hitTest(e.clientX, e.clientY) : null)
  }
  const onLeave = () => set(null)
  window.addEventListener('pointermove', onMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)
  return () => {
    window.removeEventListener('pointermove', onMove)
    document.documentElement.removeEventListener('pointerleave', onLeave)
    set(null)
  }
}

interface MapLabelsProps {
  active: boolean
  current: BodyId
  /** Body under the pointer or focused in the route (its label lights up with the ring). */
  highlight: BodyId | null
  /** Pointer hover over a body on the canvas (mouse / pen only: a tap travels). Keep it stable. */
  onHover: (body: BodyId | null) => void
}

function MapLabel({
  stop,
  current,
  highlight,
  refs,
}: {
  stop: Stop
  current: BodyId
  highlight: BodyId | null
  refs: LabelRefs
}) {
  const { t } = useLocale()
  const far = stop.id === 'luna' && !nearEarth(current) && !nearEarth(highlight)
  return (
    <span
      ref={(el) => {
        if (el) refs.current.set(stop.id, el)
        else refs.current.delete(stop.id)
      }}
      className="map-label"
      data-current={stop.id === current || undefined}
      data-hover={stop.id === highlight || undefined}
      data-far={far || undefined}
      data-on="false"
    >
      <span className="map-label__body">{t(stop.body)}</span>
      <span className="map-label__what">{t(stop.title)}</span>
    </span>
  )
}

/**
 * Labels under every body of the system map: the body and what the stop is about. The map layout
 * only changes with the canvas size and the portrait map's pan, so positions are set on activation,
 * on resize and while it is dragged, not every frame; they come from the controller (`bodyScreenCircle`), so hit circles, shader discs and labels
 * agree. Decorative: the route legend is the keyboard / screen-reader way to travel.
 */
export default function MapLabels({ active, current, highlight, onHover }: MapLabelsProps) {
  const scene = useScene()
  const refs = useRef(new Map<BodyId, HTMLSpanElement>())
  const hoverRef = useRef<BodyId | null>(null)

  useEffect(() => {
    if (!active || !scene) return
    return attachLabelPositioning(scene, refs)
  }, [active, scene])

  useEffect(() => {
    if (!active || !scene) return
    const canvas = document.querySelector<HTMLCanvasElement>('.scene-stage__canvas')
    if (!canvas) return
    return attachHover(scene, canvas, hoverRef, onHover)
  }, [active, scene, onHover])

  return (
    <div className="map-labels" data-on={active ? 'true' : 'false'} aria-hidden="true">
      {stops.map((st) => (
        <MapLabel key={st.id} stop={st} current={current} highlight={highlight} refs={refs} />
      ))}
    </div>
  )
}
