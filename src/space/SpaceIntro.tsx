import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { siteConfig } from '../config'
import { useLocale } from '../i18n/useLocale'
import Starfield from '../ui/Starfield'
import { ArrowRightIcon } from './icons'
import { s } from './strings'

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
export default function SpaceIntro({ mode, sceneShown, still, onEnter }: SpaceIntroProps) {
  const { t } = useLocale()
  const coarse = useCoarsePointer()
  const enterRef = useRef<HTMLButtonElement>(null)
  // The content stays while the layer fades out.
  const [shown, setShown] = useState<IntroMode>(mode ?? 'boot')
  if (mode && mode !== shown) setShown(mode)
  const open = mode !== null

  useEffect(() => {
    if (mode === 'welcome') enterRef.current?.focus({ preventScroll: true })
  }, [mode])

  useEffect(() => {
    if (mode !== 'welcome') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onEnter()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, onEnter])

  const status = still ? t(s.introStill) : sceneShown ? t(s.introReady) : t(s.introPreparing)

  return (
    <div
      className="intro"
      data-open={open ? 'true' : 'false'}
      data-mode={shown}
      data-scene={sceneShown || still ? 'shown' : 'starting'}
      role={shown === 'welcome' ? 'dialog' : 'status'}
      aria-modal={shown === 'welcome' && open ? true : undefined}
      aria-labelledby={shown === 'welcome' ? 'intro-title' : undefined}
      aria-hidden={open ? undefined : true}
      inert={!open}
    >
      <div className="intro__sky" aria-hidden="true">
        <Starfield />
      </div>

      {shown === 'welcome' ? (
        <div className="intro__card">
          <p className="intro__kicker">{t(s.introKicker)}</p>
          <h2 id="intro-title" className="intro__title">
            {t(s.introTitle)}
          </h2>
          <p className="intro__lead">{t(s.introLead)}</p>
          <h3 className="intro__steps-title">{t(s.introStepsLabel)}</h3>
          <ol className="intro__steps glass">
            <li>
              <span className="intro__step-n" aria-hidden="true">
                1
              </span>
              <span>{t(s.introStepPick)}</span>
            </li>
            <li>
              <span className="intro__step-n" aria-hidden="true">
                2
              </span>
              <span>{t(coarse ? s.introStepZoomTouch : s.introStepZoom)}</span>
            </li>
            <li>
              <span className="intro__step-n" aria-hidden="true">
                3
              </span>
              <span>{t(s.introStepKeys)}</span>
            </li>
          </ol>
          <div className="intro__actions">
            <button
              ref={enterRef}
              type="button"
              className="btn btn--primary glass intro__enter"
              onClick={onEnter}
            >
              <span>{t(s.introEnter)}</span>
              <ArrowRightIcon size={18} />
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
      ) : (
        <div className="intro__boot">
          <p className="intro__name">{siteConfig.name}</p>
          <p className="intro__status">
            <span className="intro__dot" />
            {t(s.booting)}
          </p>
        </div>
      )}
    </div>
  )
}
