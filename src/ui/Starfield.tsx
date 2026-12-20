import { useEffect, useRef } from 'react'

/** Small deterministic PRNG, so the sky is the same on every visit and every resize. */
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The starfield's colours, read from the theme tokens (`--starfield-*` in theme.css). */
interface Palette {
  sky: string
  band: string
  star: string
  warm: string
  cool: string
}

function readPalette(el: Element): Palette {
  const css = getComputedStyle(el)
  const token = (name: string) => css.getPropertyValue(`--starfield-${name}`).trim()
  return {
    sky: token('sky'),
    band: token('band'),
    star: token('star'),
    warm: token('warm'),
    cool: token('cool'),
  }
}

/** A `#rrggbb` token with its alpha channel set to zero: the clear end of a gradient in that hue. */
const clear = (hex: string) => `${hex}00`

/** The night itself plus a faint band of the galaxy across the upper right, barely there. */
function paintSky(ctx: CanvasRenderingContext2D, w: number, h: number, palette: Palette) {
  ctx.globalAlpha = 1
  ctx.fillStyle = palette.sky
  ctx.fillRect(0, 0, w, h)
  const band = ctx.createLinearGradient(w * 0.35, 0, w, h * 0.55)
  band.addColorStop(0, clear(palette.band))
  band.addColorStop(0.5, palette.band)
  band.addColorStop(1, clear(palette.band))
  ctx.globalAlpha = 0.045
  ctx.fillStyle = band
  ctx.fillRect(0, 0, w, h)
}

/** One star in five is warm, a few are cool, the rest take the starlight of the ink. */
function tintOf(roll: number, palette: Palette) {
  if (roll < 0.2) return palette.warm
  return roll > 0.85 ? palette.cool : palette.star
}

/** Dim stars (alpha ≤ 0.6, under 1.5 px), about one per 2400 px², the same field at every size. */
function paintStars(ctx: CanvasRenderingContext2D, w: number, h: number, palette: Palette) {
  const rand = mulberry32(20261218)
  const count = Math.round((w * h) / 2400)
  for (let i = 0; i < count; i++) {
    const x = rand() * w
    const y = rand() * h
    const bright = rand() < 0.012
    const r = bright ? 0.9 + rand() * 0.5 : 0.35 + rand() * 0.55
    ctx.globalAlpha = bright ? 0.45 + rand() * 0.15 : 0.12 + rand() * 0.3
    ctx.fillStyle = tintOf(rand(), palette)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

function paint(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth
  const h = window.innerHeight
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const palette = readPalette(canvas)
  paintSky(ctx, w, h, palette)
  paintStars(ctx, w, h, palette)
}

/**
 * The calm sky behind the reading pages: a dim, still starfield drawn once per size on a 2D canvas.
 * No WebGPU, no animation loop. Stars stay dim so text keeps its contrast.
 */
export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let frame = 0
    paint(canvas, ctx)
    const onResize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => paint(canvas, ctx))
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return <canvas ref={ref} className="starfield" aria-hidden="true" />
}
