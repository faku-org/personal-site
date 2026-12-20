import { useEffect, useRef, useState } from 'react'
import { useLocale } from '../i18n/useLocale'
import { w } from './wikiStrings'

interface Item {
  text: string
  level: 1 | 2 | 3
}

interface OutlineRefs {
  pct: { current: HTMLSpanElement | null }
  topic: { current: HTMLSpanElement | null }
  buttons: { current: (HTMLButtonElement | null)[] }
  ys: { current: number[] }
  refresh: { current: () => void }
}

const sameItems = (a: Item[], b: Item[]) =>
  a.length === b.length && a.every((x, i) => x.text === b[i]!.text && x.level === b[i]!.level)

/** Where a jump lands: the heading just under the fixed top bar. */
const JUMP_OFFSET = 96

function measureOutline(article: HTMLElement, title: string): { list: Item[]; ys: number[] } {
  const sy = window.scrollY
  const heads = [...article.querySelectorAll<HTMLElement>('h2, h3')]
  const list: Item[] = [
    { text: title, level: 1 },
    ...heads.map((h) => ({
      text: h.textContent?.trim() ?? '',
      level: (h.tagName === 'H2' ? 2 : 3) as 2 | 3,
    })),
  ]
  const ys = [0, ...heads.map((h) => h.getBoundingClientRect().top + sy - JUMP_OFFSET)]
  return { list, ys }
}

function computeActive(ys: number[], line: number): number {
  let active = 0
  for (let i = 0; i < ys.length; i++) {
    if (ys[i]! > line) break
    active = i
  }
  return active
}

function syncActive(
  buttons: (HTMLButtonElement | null)[],
  topic: HTMLSpanElement | null,
  list: Item[],
  active: number,
  title: string,
) {
  buttons.forEach((b, i) => {
    if (!b) return
    if (i === active) b.setAttribute('aria-current', 'location')
    else b.removeAttribute('aria-current')
  })
  if (topic) topic.textContent = list[active]?.text ?? title
}

function paintOutline(
  el: HTMLElement,
  refs: OutlineRefs,
  list: Item[],
  title: string,
  last: { pct: number; active: number },
): { pct: number; active: number } {
  const max = document.documentElement.scrollHeight - window.innerHeight
  const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1
  el.style.setProperty('--p', p.toFixed(4))
  const pct = Math.round(p * 100)
  // The section whose heading passed a line at 30 % of the screen; the end of the page counts
  // as the last one (short closing sections never reach the line).
  const line = p > 0.995 ? Infinity : window.scrollY + window.innerHeight * 0.3
  const active = computeActive(refs.ys.current, line)
  if (pct !== last.pct && refs.pct.current) refs.pct.current.textContent = `${pct}%`
  if (active !== last.active) {
    syncActive(refs.buttons.current, refs.topic.current, list, active, title)
  }
  return { pct, active }
}

function setupOutline(
  el: HTMLElement,
  article: HTMLElement,
  refs: OutlineRefs,
  title: string,
  setItems: (update: (prev: Item[]) => Item[]) => void,
) {
  let frame = 0
  let last = { pct: -1, active: -2 }
  let list: Item[] = []

  const draw = () => {
    frame = 0
    last = paintOutline(el, refs, list, title, last)
  }
  const refresh = () => {
    last.active = -2
    draw()
  }
  const measure = () => {
    const next = measureOutline(article, title)
    list = next.list
    refs.ys.current = next.ys
    setItems((prev) => (sameItems(prev, list) ? prev : list))
    refresh()
  }
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(draw)
  }

  const ro = new ResizeObserver(measure)
  ro.observe(article)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', measure)
  measure()
  refs.refresh.current = () => {
    last.active = -2
    draw()
  }
  return () => {
    ro.disconnect()
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', measure)
    if (frame) cancelAnimationFrame(frame)
    refs.refresh.current = () => {}
  }
}

function useOutline(title: string, watch: string) {
  const root = useRef<HTMLElement>(null)
  const pct = useRef<HTMLSpanElement>(null)
  const topic = useRef<HTMLSpanElement>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const ys = useRef<number[]>([])
  const refresh = useRef<() => void>(() => {})
  const [items, setItems] = useState<Item[]>([])

  useEffect(() => {
    const el = root.current
    const article = document.querySelector<HTMLElement>('.wiki__article')
    if (!el || !article) return
    return setupOutline(el, article, { pct, topic, buttons, ys, refresh }, title, setItems)
  }, [title, watch])

  // New buttons after the list changed: light the current one again.
  useEffect(() => refresh.current(), [items])

  const jump = (i: number) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({
      top: Math.max(0, ys.current[i] ?? 0),
      behavior: reduced ? 'instant' : 'smooth',
    })
  }

  return { root, pct, topic, buttons, items, jump }
}

/**
 * The article's outline on the right edge: every section (h2) and project (h3) as a dot on one
 * hairline rail, each a real button that jumps there; the one you are reading is lit. Above it the
 * share read and the current topic. Scroll only moves a CSS variable, two text nodes and one
 * attribute (no React render per frame); headings are measured on resize. Narrow desktops keep the
 * dots and show a label on hover / focus; the phone keeps a hairline under the top of the screen.
 */
export default function WikiProgress({ title, watch }: { title: string; watch: string }) {
  const { t } = useLocale()
  const { root, pct, topic, buttons, items, jump } = useOutline(title, watch)

  return (
    <nav className="wiki-progress" ref={root} aria-label={t(w.outlineLabel)}>
      <p className="wiki-progress__head" aria-hidden="true">
        <span className="wiki-progress__pct tabular" ref={pct} />
        <span className="wiki-progress__topic" ref={topic} />
      </p>
      <ol className="wiki-progress__list">
        {items.map((it, i) => (
          <li key={`${it.level}-${it.text}`} className="wiki-progress__entry" data-level={it.level}>
            <button
              type="button"
              className="wiki-progress__item"
              ref={(b) => {
                buttons.current[i] = b
              }}
              onClick={() => jump(i)}
              aria-label={t(w.jumpTo)(it.text)}
            >
              <span className="wiki-progress__text">{it.text}</span>
              <span className="wiki-progress__dot" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
