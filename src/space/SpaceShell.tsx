import type { RefObject } from 'react'
import type { BodyId } from '@site/scene/api'
import { Link } from 'react-router-dom'
import { useLocale } from '../i18n/useLocale'
import type { L } from '../i18n/types'
import TopBar from '../ui/TopBar'
import { ICON_MD } from './icon'
import { SettingsIcon } from './icons'
import type { Stop } from './stops'
import Halo from './Halo'
import MapLabels from './MapLabels'
import PlanetPanel from './PlanetPanel'
import RouteLegend from './RouteLegend'
import SettingsPanel from './SettingsPanel'
import SpaceIntro from './SpaceIntro'
import { useSpaceShell } from './space-shell-hooks'
import { s } from './strings'
import TravelOverlay from './TravelOverlay'
import './space.css'

function SpaceTopbar({ onSettings, onHome }: { onSettings: () => void; onHome: () => void }) {
  const { t } = useLocale()
  return (
    <TopBar place="space" onHome={onHome}>
      <button type="button" className="btn glass" onClick={onSettings} aria-haspopup="dialog">
        <SettingsIcon size={ICON_MD} />
        <span className="topbar__label">{t(s.settings)}</span>
      </button>
    </TopBar>
  )
}

function SpacePanel({
  body,
  panelRef,
  stop,
  open,
  onClose,
  onTravel,
}: {
  body: BodyId
  panelRef: RefObject<HTMLElement | null>
  stop: Stop
  open: boolean
  onClose: () => void
  onTravel: (to: BodyId) => void
}) {
  return (
    <>
      {open && <Halo body={body} />}
      <PlanetPanel ref={panelRef} stop={stop} open={open} onClose={onClose} onTravel={onTravel} />
    </>
  )
}

/* Legibility without panels: a soft darkening of the sky where text sits (see DESIGN.md). */
function SpaceChrome() {
  const { t } = useLocale()
  return (
    <>
      <div className="scrim" aria-hidden="true">
        <span className="scrim__top" />
        <span className="scrim__route" />
        <span className="scrim__panel" />
      </div>
      <a className="space-skip" href="#space-route">
        {t(s.skipToContent)}
      </a>
    </>
  )
}

function SpaceNote({ text }: { text: L }) {
  const { t } = useLocale()
  return (
    <p className="space-note" role="status">
      {t(text)}{' '}
      <Link className="space-note__link" to="/wiki">
        {t(s.lightVersion)}
      </Link>
    </p>
  )
}

/**
 * The site as a solar system: the scene fills the screen and the UI lives on it as type and glass lines.
 * Map + route legend, a docked panel per stop, a travel overlay with the destination's stories, and
 * the scene settings. The prerendered HTML (vite-plugins/seo.ts) carries the same content for
 * crawlers and for browsers without JavaScript.
 */
function SpaceLayers({ shell }: { shell: ReturnType<typeof useSpaceShell> }) {
  const {
    view,
    travel,
    menuTravel,
    stop,
    showPanel,
    panelRef,
    openIntro,
    narrow,
    mapLive,
    highlight,
    fallbackText,
    closePanel,
    skipTravel,
    startHint,
    settingsOpen,
    setSettingsOpen,
    setHoverMap,
    setHoverRoute,
    showMap,
  } = shell
  return (
    <>
      <RouteLegend
        current={view.body}
        traveling={view.trip !== null}
        mapMode={view.camera === 'map'}
        startHint={startHint && view.camera === 'map'}
        hidden={narrow && showPanel}
        onTravel={menuTravel}
        onMap={showMap}
        onIntro={openIntro}
        onHighlight={setHoverRoute}
      />

      <MapLabels active={mapLive} current={view.body} highlight={highlight} onHover={setHoverMap} />

      <SpacePanel
        body={view.body}
        panelRef={panelRef}
        stop={stop}
        open={showPanel}
        onClose={closePanel}
        onTravel={travel}
      />

      <TravelOverlay trip={view.trip} onSkip={skipTravel} />

      {fallbackText && <SpaceNote text={fallbackText} />}

      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  )
}

export default function SpaceShell() {
  const shell = useSpaceShell()
  const {
    view,
    still,
    showMap,
    showPanel,
    showIntro,
    rootRef,
    mapShown,
    enter,
    settingsOpen,
    setSettingsOpen,
  } = shell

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
        <SpaceChrome />
        <SpaceTopbar onSettings={() => setSettingsOpen(true)} onHome={showMap} />
        <SpaceLayers shell={shell} />
      </div>
      <SpaceIntro
        mode={showIntro}
        sceneShown={mapShown}
        still={still}
        loading={view.loading}
        onEnter={enter}
      />
    </>
  )
}
