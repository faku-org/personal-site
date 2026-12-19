import { useEffect, useRef, type PointerEvent } from 'react'

interface Head {
  y: number
  text: string
  level: 2 | 3
}

/**
 * Reading progress on the right edge: a hairline rail with a thumb, the share read and the section
 * you are in (a project's name under its section). Drag or click the rail to jump. Scroll only moves
 * a CSS variable and two text nodes (no React render per frame); headings are measured on resize.
 * The phone keeps only a hairline under the top of the screen.
 */
export default function WikiProgress({ title, watch }: { title: string; watch: string }) {
  const root = useRef<HTMLDivElement>(null)
  const pct = useRef<HTMLSpanElement>(null)
  const topic = useRef<HTMLSpanElement>(null)
  const sub = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const el = root.current
    const article = document.querySelector<HTMLElement>('.wiki__article')
    if (!el || !article) return
    let heads: Head[] = []
    let frame = 0
    let last = { pct: -1, topic: '', sub: '' }

    const update = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1
      el.style.setProperty('--p', p.toFixed(4))
      const n = Math.round(p * 100)
      // The section whose heading passed a line at 30 % of the screen; the end of the page counts
      // as the last one (short closing sections never reach the line).
      const line = p > 0.995 ? Infinity : window.scrollY + window.innerHeight * 0.3
      let h2 = ''
      let h3 = ''
      for (const h of heads) {
        if (h.y > line) break
        if (h.level === 2) {
          h2 = h.text
          h3 = ''
        } else h3 = h.text
      }
      const main = h3 || h2 || title
      const cap = h3 ? h2 : h2 ? title : ''
      if (n !== last.pct && pct.current) pct.current.textContent = `${n}%`
      if (main !== last.topic && topic.current) topic.current.textContent = main
      if (cap !== last.sub && sub.current) sub.current.textContent = cap
      last = { pct: n, topic: main, sub: cap }
    }
    const measure = () => {
      const sy = window.scrollY
      heads = [...article.querySelectorAll<HTMLElement>('h2, h3')].map((h) => ({
        y: h.getBoundingClientRect().top + sy,
        text: h.textContent?.trim() ?? '',
        level: h.tagName === 'H2' ? 2 : 3,
      }))
      update()
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    const ro = new ResizeObserver(measure)
    ro.observe(article)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', measure)
    measure()
    return () => {
      ro.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', measure)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [title, watch])

  // Scrub: the rail maps its height to the page.
  const jump = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const f = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    const max = document.documentElement.scrollHeight - window.innerHeight
    window.scrollTo({ top: f * max, behavior: 'instant' })
  }

  return (
    <div className="wiki-progress" ref={root} aria-hidden="true">
      <div
        className="wiki-progress__rail"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          jump(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) jump(e)
        }}
      >
        <span className="wiki-progress__fill" />
        <span className="wiki-progress__thumb">
          <span className="wiki-progress__label glass">
            <span className="wiki-progress__pct tabular" ref={pct} />
            <span className="wiki-progress__topic" ref={topic} />
            <span className="wiki-progress__sub" ref={sub} />
          </span>
        </span>
      </div>
    </div>
  )
}
