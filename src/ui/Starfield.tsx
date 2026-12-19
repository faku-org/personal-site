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

/**
 * The calm sky behind the reading pages: a dim, still starfield drawn once per size on a 2D canvas.
 * No WebGPU, no animation loop. Stars stay dim (alpha ≤ 0.6, under 1.5 px) so text keeps its contrast.
 */
export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let frame = 0
    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = window.innerWidth
      const h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = '#03050b'
      ctx.fillRect(0, 0, w, h)

      // A faint band of the galaxy across the upper right, barely there.
      const band = ctx.createLinearGradient(w * 0.35, 0, w, h * 0.55)
      band.addColorStop(0, 'rgba(120, 132, 170, 0)')
      band.addColorStop(0.5, 'rgba(120, 132, 170, 0.045)')
      band.addColorStop(1, 'rgba(120, 132, 170, 0)')
      ctx.fillStyle = band
      ctx.fillRect(0, 0, w, h)

      const rand = mulberry32(20261218)
      const count = Math.round((w * h) / 2400)
      for (let i = 0; i < count; i++) {
        const x = rand() * w
        const y = rand() * h
        const bright = rand() < 0.012
        const r = bright ? 0.9 + rand() * 0.5 : 0.35 + rand() * 0.55
        const a = bright ? 0.45 + rand() * 0.15 : 0.12 + rand() * 0.3
        const warm = rand()
        const tint = warm < 0.2 ? '255, 226, 196' : warm > 0.85 ? '200, 214, 255' : '244, 241, 234'
        ctx.fillStyle = `rgba(${tint}, ${a})`
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    draw()
    const onResize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(draw)
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return <canvas ref={ref} className="starfield" aria-hidden="true" />
}
