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

interface Box {
  l: number
  t: number
  r: number
  b: number
}
const overlaps = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t

/**
 * Where a label sits: under its body, or above it when that is taken (the inner planets sit a few
 * pixels apart on the far map), clear of the labels already placed; null when neither side is free.
 */
function labelSpot(
  c: { x: number; y: number; r: number },
  el: HTMLSpanElement,
  taken: Box[],
  above: boolean,
) {
  const gap = c.r + ringClearance(c.r)
  const w = el.offsetWidth
  const h = el.offsetHeight
  const off = c.x + c.r * 0.3 > window.innerWidth
  const tries = above ? [true, false] : [false, true]
  for (const up of tries) {
    let x = c.x
    let y = up ? c.y - gap : c.y + gap
    let shift = up ? 'translate(-50%, -100%)' : 'translate(-50%, 0)'
    if (off && !up) {
      // A body centred past the right edge (the giant Sun): label off its lower-left limb.
      x = c.x - gap * 0.72
      y = c.y + gap * 0.72
      shift = 'translate(-100%, 0)'
    }
    const l = off && !up ? x - w : x - w / 2
    const t = up ? y - h : y
    const box = { l, t, r: l + w, b: t + h }
    if (!taken.some((o) => overlaps(box, o))) return { x, y, shift, box }
  }
  return null
}

function placeLabels(scene: SceneController, refs: LabelRefs) {
  const taken: Box[] = []
  // The stop you are at (or hover) keeps its label; the rest give way in route order.
  const rank = (el: HTMLSpanElement) =>
    el.hasAttribute('data-current') || el.hasAttribute('data-hover') ? 0 : 1
  const items = stops
    .map((st) => ({ st, el: refs.current.get(st.id) }))
    .filter((it): it is { st: Stop; el: HTMLSpanElement } => !!it.el)
    .sort((x, y) => rank(x.el) - rank(y.el))
  // Other bodies' discs are in the way too (a label never covers a neighbouring planet).
  const discs = new Map<BodyId, Box>()
  for (const { st } of items) {
    const c = scene.bodyScreenCircle(st.id)
    if (c)
      discs.set(st.id, { l: c.x - c.r - 3, t: c.y - c.r - 3, r: c.x + c.r + 3, b: c.y + c.r + 3 })
  }
  for (const { st, el } of items) {
    const c = scene.bodyScreenCircle(st.id)
    if (!c) {
      el.dataset.on = 'false'
      continue
    }
    el.dataset.on = 'true' // measurable (display: none has no size)
    const others = [...discs].filter(
      ([id]) => id !== st.id && !(id === 'luna' && st.id === 'tierra'),
    )
    const spot = labelSpot(c, el, [...taken, ...others.map(([, d]) => d)], LABEL_ABOVE.has(st.id))
    if (!spot) {
      el.dataset.on = 'false'
      continue
    }
    // Luna's label while hidden takes no room.
    if (!el.hasAttribute('data-far')) taken.push(spot.box)
    el.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) ${spot.shift}`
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
