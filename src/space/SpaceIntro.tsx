import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { siteConfig } from '../config'
import { useLocale } from '../i18n/useLocale'
import Starfield from '../ui/Starfield'
import { ArrowRightIcon } from './icons'
import { s } from './strings'
import { ICON_MD } from './icon'

export type IntroMode = 'welcome' | 'boot'

interface SpaceIntroProps {
  /** null: closed (it fades out; it stays mounted so the fade can play). */
  mode: IntroMode | null
  /** The live map is on screen behind the cover (first frame painted and its maps loaded). */
  sceneShown: boolean
  /** The scene cannot run here (no WebGPU, off, error): the still images take its place. */
  still: boolean
  onEnter: () => void
}

function useCoarsePointer() {
  const [coarse, setCoarse] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const on = () => setCoarse(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return coarse
}

function IntroSky() {
  return (
    <div className="intro__sky" aria-hidden="true">
      <Starfield />
    </div>
  )
}

function Step({ n, children }: { n: number; children: string }) {
  return (
    <li>
      <span className="intro__step-n" aria-hidden="true">
        {n}
      </span>
      <span>{children}</span>
    </li>
  )
}

function WelcomeCard({
  sceneShown,
  still,
  enterRef,
  onEnter,
}: {
  sceneShown: boolean
  still: boolean
  enterRef: RefObject<HTMLButtonElement | null>
  onEnter: () => void
}) {
  const { t } = useLocale()
  const coarse = useCoarsePointer()
  const status = still ? t(s.introStill) : sceneShown ? t(s.introReady) : t(s.introPreparing)
  return (
    <div className="intro__card">
      <p className="intro__kicker">{t(s.introKicker)}</p>
      <h2 id="intro-title" className="intro__title">
        {t(s.introTitle)}
      </h2>
      <p className="intro__lead">{t(s.introLead)}</p>
      <h3 className="intro__steps-title">{t(s.introStepsLabel)}</h3>
      <ol className="intro__steps glass">
        <Step n={1}>{t(s.introStepPick)}</Step>
        <Step n={2}>{t(coarse ? s.introStepZoomTouch : s.introStepZoom)}</Step>
        <Step n={3}>{t(s.introStepKeys)}</Step>
      </ol>
      <div className="intro__actions">
        <button
          ref={enterRef}
          type="button"
          className="btn btn--primary glass intro__enter"
          onClick={onEnter}
        >
          <span>{t(s.introEnter)}</span>
          <ArrowRightIcon size={ICON_MD} />
        </button>
        <Link to="/wiki" className="btn btn--quiet glass">
          {t(s.introWiki)}
        </Link>
      </div>
      <p className="intro__status" aria-live="polite">
        <span className="intro__dot" data-ready={sceneShown || still || undefined} />
        {status}
      </p>
    </div>
  )
}

function BootCard() {
  const { t } = useLocale()
  return (
    <div className="intro__boot">
      <p className="intro__name">{siteConfig.name}</p>
      <p className="intro__status">
        <span className="intro__dot" />
        {t(s.booting)}
      </p>
    </div>
  )
}

/**
 * The page's introduction and its boot cover, one layer over the scene.
 *
 * - `welcome`: the first visit (and the route's "How this site works" button). What the site is, how
 *   to move around it, one way in. The scene starts behind it: while the first frame is not on screen
 *   the cover is the night sky itself (a still starfield), so no blank canvas ever shows; once the map
 *   is painted the cover thins to a scrim and the system shows through.
 * - `boot`: a returning visitor whose scene is still starting: the name and one status line, lifted
 *   as soon as the first map frame is really on screen.
 */
/** The content stays while the layer fades out; track the last non-null mode. */
function useShownMode(mode: IntroMode | null): IntroMode {
  const [shown, setShown] = useState<IntroMode>(mode ?? 'boot')
  if (mode && mode !== shown) setShown(mode)
  return shown
}

function useWelcomeFocus(mode: IntroMode | null, enterRef: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    if (mode === 'welcome') enterRef.current?.focus({ preventScroll: true })
  }, [mode, enterRef])
}

function useWelcomeEscape(mode: IntroMode | null, onEnter: () => void) {
  const onEnterEvent = useEffectEvent(onEnter)
  useEffect(() => {
    if (mode !== 'welcome') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onEnterEvent()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode])
}

export default function SpaceIntro({ mode, sceneShown, still, onEnter }: SpaceIntroProps) {
  const enterRef = useRef<HTMLButtonElement>(null)
  const shown = useShownMode(mode)
  const open = mode !== null
  const welcome = shown === 'welcome'
  const sceneReady = sceneShown || still
  useWelcomeFocus(mode, enterRef)
  useWelcomeEscape(mode, onEnter)

  return (
    <div
      className="intro"
      data-open={open ? 'true' : 'false'}
      data-mode={shown}
      data-scene={sceneReady ? 'shown' : 'starting'}
      role={welcome ? 'dialog' : 'status'}
      aria-modal={welcome && open ? true : undefined}
      aria-labelledby={welcome ? 'intro-title' : undefined}
      aria-hidden={open ? undefined : true}
      inert={!open}
    >
      <IntroSky />
      {welcome ? (
        <WelcomeCard sceneShown={sceneShown} still={still} enterRef={enterRef} onEnter={onEnter} />
      ) : (
        <BootCard />
      )}
    </div>
  )
}
