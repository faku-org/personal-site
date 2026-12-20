import type { CSSProperties, RefObject } from 'react'
import { Link } from 'react-router-dom'
import type { BodyId } from '@site/scene/api'
import { siteConfig } from '../config'
import { useLocale } from '../i18n/useLocale'
import { MapIcon } from '../space/icons'
import { s } from '../space/strings'
import { neighbour, stopById, stopIndex, stopOrgs, stops, type Stop } from '../space/stops'

// Intrinsic 16:9 size of the mid photo tier; reserves the box before the image loads.
const PHOTO_W = 1280
const PHOTO_H = 720
import { ICON_SMALL } from '../ui/iconSizes'
import { PLANET_FACTS } from './wikiContent'
import { w } from './wikiStrings'
import { WikiPlanetImage } from './WikiPlanetImage'

/* ─── Background ─── */

export function WikiHero({ id }: { id: BodyId }) {
  return (
    <>
      <div className="wiki__horizon" aria-hidden="true" key={id}>
        {/* Same tiers as the article photo, low first and reused from the cache when possible. */}
        <WikiPlanetImage
          id={id}
          className="wiki__planet"
          alt=""
          width={PHOTO_W}
          height={PHOTO_H}
          loading="eager"
          fetchPriority="low"
        />
        <span className="wiki__ground" />
      </div>
      <div className="wiki__shade" aria-hidden="true" />
    </>
  )
}

/* ─── Left index ─── */

function WikiAside() {
  const { t } = useLocale()
  return (
    <div className="wiki__aside-extra">
      <div className="wiki__note glass">
        <p className="wiki__note-title">{t(w.lightTitle)}</p>
        <p className="wiki__note-text">{t(w.lightBody)}</p>
      </div>
      <div className="wiki__note glass">
        <p className="wiki__note-title">{t(w.agentsTitle)}</p>
        <p className="wiki__note-text">{t(w.agentsBody)}</p>
        <p className="wiki__note-links">
          <a href="/llms.txt">llms.txt</a>
          <a href="/llms-full.txt">llms-full.txt</a>
        </p>
      </div>
      <Link to="/" className="btn btn--small glass">
        <MapIcon size={ICON_SMALL} />
        <span>{t(w.openMap)}</span>
      </Link>
    </div>
  )
}

export function WikiIndex({ id }: { id: BodyId }) {
  const { t } = useLocale()
  return (
    <aside className="wiki__aside">
      <div className="wiki__intro">
        <p className="wiki__kicker">{t(w.introKicker)}</p>
        <p className="wiki__blurb">{t(w.intro)}</p>
      </div>
      <nav aria-label={t(w.navLabel)}>
        <ol className="wiki__toc glass">
          {stops.map((st) => {
            const here = st.id === id
            return (
              <li key={st.id}>
                <Link
                  to={`/wiki/${st.id}`}
                  className="wiki__toc-link"
                  aria-current={here ? 'page' : undefined}
                >
                  <span className="wiki__toc-mark" aria-hidden="true" />
                  <span className="wiki__toc-body">{t(st.body)}</span>
                  <span className="wiki__toc-what">{t(st.title)}</span>
                </Link>
              </li>
            )
          })}
        </ol>
      </nav>
      <WikiAside />
    </aside>
  )
}

/* ─── Article head and lede ─── */

function StopLead({ stop }: { stop: Stop }) {
  const { t } = useLocale()
  if (stop.kind === 'home') return <p className="wiki__lead">{t(s.homeLead)}</p>
  if (stop.kind === 'blog') return <p className="wiki__lead">{t(s.blogLead)}</p>
  if (stop.kind === 'roadmap') return <p className="wiki__lead">{t(s.roadmapSoon)}</p>
  const orgs = stopOrgs(stop)
  if (orgs[0]) return <p className="wiki__lead">{t(orgs[0].purpose)}</p>
  return null
}

export function WikiHead({
  stop,
  id,
  heading,
}: {
  stop: Stop
  id: BodyId
  heading: RefObject<HTMLHeadingElement | null>
}) {
  const { t } = useLocale()
  return (
    <header className="wiki__head">
      <p className="wiki__eyebrow">
        {t(w.name)} · {stopIndex(id) + 1}/{stops.length}
      </p>
      <h1 id="wiki-title" className="wiki__title" ref={heading} tabIndex={-1}>
        {t(stop.body)}
        <span className="wiki__title-sub"> — {t(stop.title)}</span>
      </h1>
      <StopLead stop={stop} />
    </header>
  )
}

export function WikiLede({ stop, id }: { stop: Stop; id: BodyId }) {
  const { t } = useLocale()
  return (
    <div className="wiki__lede">
      <figure className="wiki__figure">
        <WikiPlanetImage
          id={id}
          className="wiki__photo"
          alt={t(w.photoAlt)(t(stop.body))}
          width={PHOTO_W}
          height={PHOTO_H}
          loading="lazy"
        />
        <figcaption>{t(w.photoCaption)(t(stop.body))}</figcaption>
      </figure>

      <section className="wiki__section wiki__section--facts" aria-labelledby="wiki-facts">
        <h2 id="wiki-facts" className="wiki__h2">
          {t(w.factsTitle)}
        </h2>
        <dl
          className="wiki__facts glass"
          style={{ '--n': PLANET_FACTS[id].length } as CSSProperties}
        >
          {PLANET_FACTS[id].map((f) => (
            <div key={t(f.label)}>
              <dt>{t(f.label)}</dt>
              <dd>{t(f.value)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}

/* ─── Footer ─── */

export function WikiFooter({ id }: { id: BodyId }) {
  const { t } = useLocale()
  const prev = stopById[neighbour(id, -1)]
  const next = stopById[neighbour(id, 1)]
  return (
    <footer className="wiki__foot">
      <nav className="wiki__pager" aria-label={t(w.articleNav)}>
        <Link to={`/wiki/${prev.id}`} className="wiki__pager-link glass">
          <span className="wiki__pager-dir">{t(w.prevStop)}</span>
          <span className="wiki__pager-name">{t(prev.body)}</span>
        </Link>
        <Link to={`/wiki/${next.id}`} className="wiki__pager-link glass">
          <span className="wiki__pager-dir">{t(w.nextStop)}</span>
          <span className="wiki__pager-name">{t(next.body)}</span>
        </Link>
      </nav>
      <nav className="wiki__foot-links" aria-label={t(w.name)}>
        <Link to="/">{t(w.openMap)}</Link>
        <Link to="/timeline">{t(w.openTimeline)}</Link>
        <Link to="/blog">{t(w.openBlog)}</Link>
        <a href="/llms.txt">llms.txt</a>
        <a href="/llms-full.txt">llms-full.txt</a>
      </nav>
      <p className="wiki__updated">
        {siteConfig.name} · {t(siteConfig.tagline)}
      </p>
    </footer>
  )
}
