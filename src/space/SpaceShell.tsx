import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { BodyId } from '@site/scene/api'
import { useLocale } from '../i18n/useLocale'
import TopBar from '../ui/TopBar'
import { attachSpaceAudio, uiTick } from './audio'
import { SettingsIcon } from './icons'
import Halo from './Halo'
import MapLabels from './MapLabels'
import PlanetPanel from './PlanetPanel'
import RouteLegend from './RouteLegend'
import { loadScene, useScene, useSceneEvents, useSceneView } from './scene'
import SettingsPanel from './SettingsPanel'
import SpaceIntro, { type IntroMode } from './SpaceIntro'
import { isStopId, neighbour, stopById } from './stops'
import { s } from './strings'
import TravelOverlay from './TravelOverlay'
import './space.css'

const ARRIVED_KEY = 'space:arrived'
/** The introduction was seen (dismissed) once on this browser: it does not open by itself again. */
const INTRO_KEY = 'space:intro'
// The boot cover waits this long for the map's planet maps after the first frame, then lifts anyway.
const TEXTURE_WAIT_MS = 1800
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

function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) === '1'
  } catch {
    return false
  }
}

function markIntroSeen() {
  try {
    localStorage.setItem(INTRO_KEY, '1')
  } catch {
    // private mode: the introduction opens again next visit
  }
}

function markArrived(): boolean {
  if (arrivedThisSession()) return false
  try {
    sessionStorage.setItem(ARRIVED_KEY, '1')
  } catch {
    // private mode: the arrival plays on every load
  }
  return true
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
 * The site as a solar system: the scene fills the screen and the UI lives on it as type and glass lines.
 * Map + route legend, a docked panel per stop, a travel overlay with the destination's stories, and
 * the scene settings. The prerendered HTML (vite-plugins/seo.ts) carries the same content for
 * crawlers and for browsers without JavaScript.
 */
export default function SpaceShell() {
  const { t } = useLocale()
  const scene = useScene()
  const view = useSceneView()
  const narrow = useNarrow()
  const [panelOpen, setPanelOpen] = useState(() => bodyFromHash() !== null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [startHint, setStartHint] = useState(() => bodyFromHash() === null)
  // The introduction on a first visit to the map (a shared deep link goes straight to its stop);
  // otherwise the boot cover until the scene's first frame is on screen (null once it is).
  const [intro, setIntro] = useState<IntroMode | null>(() =>
    bodyFromHash() === null && !introSeen() ? 'welcome' : 'boot',
  )
  // The map is really on screen: first frame painted and (briefly waited for) its planet maps.
  const [texturesWaited, setTexturesWaited] = useState(false)
  // Map highlight: the body under the pointer on the canvas, else the route stop hovered / focused.
  const [hoverMap, setHoverMap] = useState<BodyId | null>(null)
  const [hoverRoute, setHoverRoute] = useState<BodyId | null>(null)
  const panelRef = useRef<HTMLElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const booted = useRef(false)

  // First load: deep link -> that stop; otherwise the FTL exit into the map (once per session).
  useEffect(() => {
    void loadScene()
  }, [])
  // Sound: inside-the-ship layer + the current body's radio bed (settings-driven, first-gesture unlock).
  useEffect(() => {
    if (!scene) return
    return attachSpaceAudio(scene)
  }, [scene])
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
    // First visit: the arrival waits for "Enter the system" (the introduction is in front of it).
    if (!introSeen()) return
    if (markArrived()) void scene.arrive('sol')
  }, [scene])

  const mapShown =
    view.painted && (view.textures || texturesWaited || view.camera !== 'map' || !!view.trip)
  const still = view.fallback !== null
  // Planet maps get a short grace after the first frame; a slow network does not hold the cover.
  useEffect(() => {
    if (!view.painted || view.textures) return
    const id = window.setTimeout(() => setTexturesWaited(true), TEXTURE_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [view.painted, view.textures])
  // The boot cover lifts once the scene is on screen, or the still images stand in for it.
  const showIntro: IntroMode | null = intro === 'boot' && (mapShown || still) ? null : intro

  const enter = useCallback(() => {
    markIntroSeen()
    setIntro('boot')
    if (scene && !bodyFromHash() && markArrived()) void scene.arrive('sol')
  }, [scene])
  const openIntro = useCallback(() => setIntro('welcome'), [])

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
        // The scene left the body for the map by itself (zoomed far out): the panel goes with it.
        if (e.type === 'camera' && e.mode === 'map') setPanelOpen(false)
        if (e.type === 'pick' && e.body) {
          if (scene?.cameraMode === 'map') travel(e.body)
          else setPanelOpen(true)
        }
      },
      [scene, travel],
    ),
  )

  // The panel (and the route column beside it on desktop) takes part of the canvas; the scene keeps the
  // body centred in what is left. The halo fades out where that free area ends.
  useEffect(() => {
    const root = rootRef.current
    if (!scene || !root) return
    const el = panelRef.current
    if (!panelOpen || view.trip || !el) {
      scene.setViewInset({})
      return
    }
    const apply = () => {
      root.style.setProperty('--panel-b', `${Math.round(el.getBoundingClientRect().bottom)}px`)
      root.style.setProperty('--panel-h', `${el.offsetHeight}px`)
      if (narrow) {
        scene.setViewInset({ bottom: el.offsetHeight })
        root.style.setProperty('--clip-r', '0px')
        root.style.setProperty('--fade-r', '0px')
        root.style.setProperty('--clip-b', `${el.offsetHeight}px`)
        root.style.setProperty('--fade-b', '48px')
        return
      }
      const route = document.getElementById('space-route')
      const left = route ? Math.round(route.getBoundingClientRect().right) + 16 : 0
      scene.setViewInset({ left, right: el.offsetWidth + 16 })
      root.style.setProperty('--clip-r', `${el.offsetWidth + 16}px`)
      root.style.setProperty('--fade-r', '56px')
      root.style.setProperty('--clip-b', '0px')
      root.style.setProperty('--fade-b', '0px')
    }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(el)
    return () => ro.disconnect()
  }, [scene, panelOpen, narrow, view.trip])

  // Keyboard: arrows walk the route, Esc closes the topmost layer (the dialog handles its own).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpen || showIntro || e.defaultPrevented) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Escape') {
        if (view.trip || view.approach) scene?.skipTravel()
        else if (panelOpen) setPanelOpen(false)
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (view.trip || view.approach) return
        travel(neighbour(view.body, e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scene, settingsOpen, showIntro, panelOpen, view.trip, view.approach, view.body, travel])

  const stop = stopById[view.body]
  const showPanel = panelOpen && !view.trip
  // UI tick when a stop panel opens or closes (not on first mount).
  const lastPanel = useRef<boolean | null>(null)
  useEffect(() => {
    if (lastPanel.current !== null && lastPanel.current !== showPanel) uiTick('panel')
    lastPanel.current = showPanel
  }, [showPanel])
  const fallbackText =
    view.fallback === 'no-webgpu'
      ? s.noWebgpu
      : view.fallback === 'error'
        ? s.sceneError
        : view.fallback === 'disabled'
          ? s.sceneOff
          : null
  const mapLive = view.camera === 'map' && view.live && !view.trip && !fallbackText
  const highlight = mapLive ? (hoverMap ?? hoverRoute) : null
  useEffect(() => {
    scene?.setHighlight(highlight)
  }, [scene, highlight])

  return (
    <>
      <div
        ref={rootRef}
        className="space"
        inert={showIntro !== null}
        data-dialog={settingsOpen ? 'open' : 'closed'}
        data-panel={showPanel ? 'open' : 'closed'}
        data-trip={view.trip ? 'on' : 'off'}
        data-map={view.camera === 'map' ? 'on' : 'off'}
      >
        {/* Legibility without panels: a soft darkening of the sky where text sits (see DESIGN.md). */}
        <div className="scrim" aria-hidden="true">
          <span className="scrim__top" />
          <span className="scrim__route" />
          <span className="scrim__panel" />
        </div>

        <a className="space-skip" href="#space-route">
          {t(s.skipToContent)}
        </a>

        <TopBar place="space" onHome={showMap}>
          <button
            type="button"
            className="btn glass"
            onClick={() => setSettingsOpen(true)}
            aria-haspopup="dialog"
          >
            <SettingsIcon size={18} />
            <span className="topbar__label">{t(s.settings)}</span>
          </button>
        </TopBar>

        <RouteLegend
          current={view.body}
          traveling={view.trip !== null}
          mapMode={view.camera === 'map'}
          startHint={startHint && view.camera === 'map'}
          hidden={narrow && showPanel}
          onTravel={travel}
          onMap={showMap}
          onIntro={openIntro}
          onHighlight={setHoverRoute}
        />

        <MapLabels
          active={mapLive}
          current={view.body}
          highlight={highlight}
          onHover={setHoverMap}
        />

        {showPanel && <Halo body={view.body} />}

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
            {t(fallbackText)}{' '}
            <Link className="space-note__link" to="/wiki">
              {t(s.lightVersion)}
            </Link>
          </p>
        )}

        <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </div>
      <SpaceIntro mode={showIntro} sceneShown={mapShown} still={still} onEnter={enter} />
    </>
  )
}
