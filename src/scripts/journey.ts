// Progressive enhancement for the journey. Everything here is optional: without it the bar links,
// the map (#mapa via :target) and every page still work. Listeners are delegated on `document`, so
// they survive Astro's client-side page swaps.
import { navigate } from 'astro:transitions/client'

const THEME_KEY = 'faku-theme'

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target.closest('input, textarea, select, [contenteditable="true"]') !== null
  )
}

function mapDialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>('dialog#mapa')
}

function go(which: 'prev' | 'next') {
  const link = document.querySelector<HTMLAnchorElement>(`[data-nav-${which}]`)
  if (link) navigate(link.href)
}

// ─── Keyboard: ← / → move between stops ───
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  if (isTyping(event.target) || mapDialog()?.open) return
  // Inside something that scrolls sideways, arrows scroll it instead.
  if (event.target instanceof HTMLElement && event.target.closest('[data-scroll-x], pre, table'))
    return
  event.preventDefault()
  go(event.key === 'ArrowLeft' ? 'prev' : 'next')
})

// ─── Swipe on touch: a clear horizontal flick moves between stops ───
let touch: { x: number; y: number; t: number } | null = null
document.addEventListener(
  'touchstart',
  (event) => {
    const target = event.target as HTMLElement | null
    if (
      event.touches.length !== 1 ||
      target?.closest('[data-scroll-x], pre, table, dialog, input, textarea')
    ) {
      touch = null
      return
    }
    const t = event.touches[0]
    touch = { x: t.clientX, y: t.clientY, t: event.timeStamp }
  },
  { passive: true },
)
document.addEventListener(
  'touchend',
  (event) => {
    if (!touch) return
    const t = event.changedTouches[0]
    const dx = t.clientX - touch.x
    const dy = t.clientY - touch.y
    const quick = event.timeStamp - touch.t < 600
    touch = null
    if (quick && Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 2) go(dx > 0 ? 'prev' : 'next')
  },
  { passive: true },
)

// ─── Map dialog ───
document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null
  if (!target) return
  const dialog = mapDialog()
  if (!dialog) return

  const opener = target.closest<HTMLElement>('[data-map-open]')
  if (opener) {
    event.preventDefault()
    if (!dialog.open) {
      dialog.showModal()
      // Esc or close: focus goes back to what opened the map.
      dialog.addEventListener('close', () => opener.isConnected && opener.focus(), { once: true })
    }
    // Two layouts exist (wide and tall); focus the current stop in the one on screen.
    const current = [...dialog.querySelectorAll<HTMLElement>('[aria-current="page"]')].find(
      (el) => el.getClientRects().length > 0,
    )
    current?.focus()
    return
  }
  if (target.closest('[data-map-close]')) {
    event.preventDefault()
    dialog.close()
    return
  }
  // A click on the backdrop (the dialog box itself, outside the panel) closes it.
  if (target === dialog) dialog.close()
  // Following a link inside the map: close it so the next page starts clean.
  if (target.closest('dialog#mapa a[href]')) dialog.close()
})

// ─── Theme toggle ───
function applyTheme(theme: 'night' | 'ice') {
  document.documentElement.dataset.theme = theme
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]'))
    button.setAttribute('aria-pressed', String(theme === 'ice'))
  const color = theme === 'ice' ? '#eef9fd' : '#0a1021'
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    meta.content = color
}

document.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement | null)?.closest('[data-theme-toggle]')
  if (!button) return
  const next = document.documentElement.dataset.theme === 'ice' ? 'night' : 'ice'
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  applyTheme(next)
})

// ─── Back to top: shown after the first screen ───
function syncBackToTop() {
  const button = document.querySelector<HTMLElement>('[data-back-to-top]')
  if (button) button.dataset.shown = String(window.scrollY > window.innerHeight * 0.9)
}
window.addEventListener('scroll', syncBackToTop, { passive: true })
document.addEventListener('click', (event) => {
  if (!(event.target as HTMLElement | null)?.closest('[data-back-to-top]')) return
  event.preventDefault()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  document.querySelector<HTMLElement>('#contenido')?.focus({ preventScroll: true })
})

document.addEventListener('astro:page-load', () => {
  applyTheme(document.documentElement.dataset.theme === 'ice' ? 'ice' : 'night')
  syncBackToTop()
})
