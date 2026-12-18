import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { BodyId } from '@site/scene/api'
import { siteConfig } from '../config'
import { useLocale } from '../i18n/useLocale'
import { BookIcon, SettingsIcon, TimelineIcon } from './icons'
import Halo from './Halo'
import PlanetPanel from './PlanetPanel'
import RouteLegend from './RouteLegend'
import { loadScene, useScene, useSceneEvents, useSceneView } from './scene'
import SettingsPanel from './SettingsPanel'
import { isStopId, neighbour, stopById } from './stops'
import { s } from './strings'
import TravelOverlay from './TravelOverlay'
import './space.css'

const ARRIVED_KEY = 'space:arrived'
const NARROW = '(max-width: 760px)'

function bodyFromHash(): BodyId | null {
  if (typeof window === 'undefined') return null
  const h = window.location.hash.replace(/^#/, '')
  return isStopId(h) ? h : null
}

function arrivedThisSession(): boolean {
  try {
    return sessionStorage.getItem(ARRIVED_KEY) === '1'
  } catch {
    return true
  }
}

function useNarrow() {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(NARROW).matches,
  )
  useEffect(() => {
    const mq = window.matchMedia(NARROW)
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return narrow
}

/**
 * The site as a solar system: the scene fills the screen, the UI floats over it, flat.
 * Map + route legend, a docked panel per stop, a travel overlay with the destination's stories, and
 * the scene settings. The prerendered HTML (vite-plugins/seo.ts) carries the same content for
 * crawlers and for browsers without JavaScript.
 */
export default function SpaceShell() {
  const { locale, toggleLocale, t } = useLocale()
  const scene = useScene()
  const view = useSceneView()
  const narrow = useNarrow()
  const [panelOpen, setPanelOpen] = useState(() => bodyFromHash() !== null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [startHint, setStartHint] = useState(() => bodyFromHash() === null)
  const panelRef = useRef<HTMLElement>(null)
  const booted = useRef(false)

  // First load: deep link -> that stop; otherwise the FTL exit into the map (once per session).
  useEffect(() => {
    void loadScene()
  }, [])
  useEffect(() => {
    if (!scene || booted.current) return
    booted.current = true
    const deep = bodyFromHash()
    if (deep) {
      scene.setCameraMode('focus')
      scene.setBody(deep)
      return
    }
    scene.setCameraMode('map')
    if (arrivedThisSession()) return
    try {
      sessionStorage.setItem(ARRIVED_KEY, '1')
    } catch {
      // private mode: the arrival plays on every load
    }
    void scene.arrive('sol')
  }, [scene])

  // The stop lives in the URL hash, so a stop can be shared and Back leaves the site normally.
  useEffect(() => {
    if (!scene) return
    const url = new URL(window.location.href)
    url.hash = view.camera === 'map' && !view.trip ? '' : view.body
    if (url.href !== window.location.href) window.history.replaceState(null, '', url)
  }, [scene, view.body, view.camera, view.trip])

  const travel = useCallback(
    (to: BodyId) => {
      if (!scene) return
      setStartHint(false)
      setPanelOpen(false)
      void scene.travelTo(to)
    },
    [scene],
  )

  const showMap = useCallback(() => {
    setPanelOpen(false)
    scene?.setCameraMode('map')
  }, [scene])

  // Arrival at a stop opens its panel; a pick on the framed body does too.
  useSceneEvents(
    useCallback(
      (e) => {
        if (e.type === 'travel-end' && scene?.cameraMode !== 'map') setPanelOpen(true)
        if (e.type === 'pick' && e.body) {
          if (scene?.cameraMode === 'map') travel(e.body)
          else setPanelOpen(true)
        }
      },
      [scene, travel],
    ),
  )

  // The panel takes part of the canvas; the scene keeps the body centred in what is left.
  useEffect(() => {
    if (!scene) return
    const el = panelRef.current
    if (!panelOpen || !el) {
      scene.setViewInset({})
      return
    }
    const apply = () =>
      scene.setViewInset(narrow ? { bottom: el.offsetHeight } : { right: el.offsetWidth + 16 })
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(el)
    return () => ro.disconnect()
  }, [scene, panelOpen, narrow])

  // Keyboard: arrows walk the route, Esc closes the topmost layer (the dialog handles its own).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpen || e.defaultPrevented) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Escape') {
        if (view.trip) scene?.skipTravel()
        else if (panelOpen) setPanelOpen(false)
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (view.trip) return
        travel(neighbour(view.body, e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scene, settingsOpen, panelOpen, view.trip, view.body, travel])

  const stop = stopById[view.body]
  const showPanel = panelOpen && !view.trip
  const fallbackText =
    view.fallback === 'no-webgpu'
      ? s.noWebgpu
      : view.fallback === 'error'
        ? s.sceneError
        : view.fallback === 'disabled'
          ? s.sceneOff
          : null

  return (
    <div className="fk-night space" data-panel={showPanel ? 'open' : 'closed'}>
      <a className="space-skip" href="#space-route">
        {t(s.skipToContent)}
      </a>

      <header className="space-top">
        <Link to="/" className="space-brand" aria-label={t(s.home)} onClick={showMap}>
          {siteConfig.name}
        </Link>
        <nav className="space-top__actions" aria-label={t(s.siteNav)}>
          <Link to="/timeline" className="space-btn space-btn--ghost">
            <TimelineIcon size={18} />
            <span className="space-btn__label">{t(s.timeline)}</span>
          </Link>
          <Link to="/blog" className="space-btn space-btn--ghost">
            <BookIcon size={18} />
            <span className="space-btn__label">{t(s.blog)}</span>
          </Link>
          <button
            type="button"
            className="space-btn space-btn--ghost space-btn--icon"
            onClick={toggleLocale}
            aria-label={t(s.languageToggle)}
          >
            <span aria-hidden="true">{locale === 'es' ? 'EN' : 'ES'}</span>
          </button>
          <button
            type="button"
            className="space-btn"
            onClick={() => setSettingsOpen(true)}
            aria-haspopup="dialog"
          >
            <SettingsIcon size={18} />
            <span className="space-btn__label">{t(s.settings)}</span>
          </button>
        </nav>
      </header>

      <RouteLegend
        current={view.body}
        traveling={view.trip !== null}
        mapMode={view.camera === 'map'}
        startHint={startHint && view.camera === 'map'}
        hidden={narrow && showPanel}
        onTravel={travel}
        onMap={showMap}
      />

      {showPanel && <Halo body={view.body} label={`${t(stop.body)} · ${t(stop.title)}`} />}

      <PlanetPanel
        ref={panelRef}
        stop={stop}
        open={showPanel}
        onClose={() => setPanelOpen(false)}
        onTravel={travel}
      />

      <TravelOverlay trip={view.trip} onSkip={() => scene?.skipTravel()} />

      {fallbackText && (
        <p className="space-note" role="status">
          {t(fallbackText)}
        </p>
      )}

      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}
