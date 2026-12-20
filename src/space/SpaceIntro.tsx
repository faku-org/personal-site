import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { siteConfig } from '../config'
import type { L } from '../i18n/types'
import { useLocale } from '../i18n/useLocale'
import Starfield from '../ui/Starfield'
import { ArrowRightIcon } from './icons'
import type { SceneLoading } from './scene-view'
import { s, sd } from './strings'
import { ICON_MD } from './icon'

export type IntroMode = 'welcome' | 'boot'

interface SpaceIntroProps {
  /** null: closed (it fades out; it stays mounted so the fade can play). */
  mode: IntroMode | null
  /** The live scene is on screen behind the cover (first frame painted). */
  sceneShown: boolean
  /** The scene cannot run here (no WebGPU, off, error): the still images take its place. */
  still: boolean
  /** Boot progress while the first frame is not painted yet. */
  loading: SceneLoading | null
  onEnter: () => void
}

// Each boot step has a localized message and a slice of the progress bar (0..1 overall).
const STAGES: Record<SceneLoading['step'], { text: L; base: number; weight: number }> = {
  engine: { text: sd.engine, base: 0, weight: 0.25 },
  shaders: { text: sd.shaders, base: 0.25, weight: 0.35 },
  'first-frame': { text: sd.firstFrame, base: 0.6, weight: 0.15 },
  system: { text: sd.system, base: 0.75, weight: 0.25 },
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

function bootPercent(loading: SceneLoading | null): number {
  if (!loading) return 0
  const stage = STAGES[loading.step]
  const p = Math.max(0, Math.min(1, loading.progress))
  return Math.round(Math.max(0, Math.min(1, stage.base + p * stage.weight)) * 100)
}

function WelcomeCard({
  sceneShown,
  still,
  loading,
  enterRef,
  onEnter,
}: {
  sceneShown: boolean
  still: boolean
  loading: SceneLoading | null
  enterRef: RefObject<HTMLButtonElement | null>
  onEnter: () => void
}) {
  const { t } = useLocale()
  const coarse = useCoarsePointer()
  const preparing = loading ? t(STAGES[loading.step].text) : t(s.introPreparing)
  const status = still ? t(s.introStill) : sceneShown ? t(s.introReady) : preparing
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

function BootCard({ loading }: { loading: SceneLoading | null }) {
  const { t } = useLocale()
  const label = t(loading ? STAGES[loading.step].text : s.booting)
  const pct = bootPercent(loading)
  return (
    <div className="intro__boot">
      <p className="intro__name">{siteConfig.name}</p>
      <p className="intro__status" aria-live="polite">
        <span className="intro__dot" />
        {label}
      </p>
      <div
        className="intro__progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={label}
        data-indeterminate={!loading || undefined}
      >
        <span style={loading ? { width: `${Math.max(4, pct)}%` } : undefined} />
      </div>
      <p className="intro__hint">{t(sd.slow)}</p>
    </div>
  )
}

/**
 * The page's introduction and its boot cover, one layer over the scene.
 *
 * - `welcome`: the first visit (and the route's "How this site works" button). What the site is, how
 *   to move around it, one way in. The scene starts behind it: while the first frame is not on screen
 *   the cover is the night sky itself (a still starfield), so no blank canvas ever shows; once the
 *   scene is painted the cover thins to a scrim and the Sun shows through.
 * - `boot`: a returning visitor whose scene is still starting: the name, the current boot stage, a
 *   slim progress bar and a slow-device hint, lifted as soon as the first frame is really on screen.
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

export default function SpaceIntro({ mode, sceneShown, still, loading, onEnter }: SpaceIntroProps) {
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
        <WelcomeCard
          sceneShown={sceneShown}
          still={still}
          loading={loading}
          enterRef={enterRef}
          onEnter={onEnter}
        />
      ) : (
        <BootCard loading={loading} />
      )}
    </div>
  )
}
