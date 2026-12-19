import { useEffect, useRef, type CSSProperties } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import type { BodyId } from '@site/scene/api'
import { siteConfig, socialLinks, type Project } from '../config'
import { statusLabels } from '../i18n/strings'
import { useLocale } from '../i18n/useLocale'
import { DEFAULT_DESCRIPTION, SITE_NAME } from '../seo/site'
import { useHead } from '../seo/useHead'
import { ExternalIcon, MapIcon } from '../space/icons'
import { s } from '../space/strings'
import {
  START_STOP,
  isStopId,
  neighbour,
  stopById,
  stopIndex,
  stopOrgs,
  stopProjects,
  stops,
  type Stop,
} from '../space/stops'
import TopBar from '../ui/TopBar'
import TopVeil from '../ui/TopVeil'
import { PLANET_FACTS, WIKI_POSTER } from './wikiContent'
import WikiProgress from './WikiProgress'
import { w } from './wikiStrings'
import './wiki.css'

/**
 * The text-first wiki of the whole portfolio: one stop per article, chosen from a left index
 * (desktop) or tabs (phone). Planet photos and the stop's own planet sitting on the horizon
 * behind the article. No canvas, no WebGPU, no scene chunk: this is also the light version.
 */
export default function WikiPage() {
  const params = useParams()
  const { t } = useLocale()
  const raw = params.body ?? START_STOP
  const valid = isStopId(raw)
  const id: BodyId = valid ? (raw as BodyId) : START_STOP
  const stop = stopById[id]
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    window.scrollTo({ top: 0 })
    heading.current?.focus({ preventScroll: true })
  }, [id])

  // The wiki scrolls without a visible scrollbar (wheel, keys and touch unchanged): the outline on
  // the right shows where you are. Scoped to this route.
  useEffect(() => {
    const html = document.documentElement
    html.dataset.wiki = 'on'
    return () => {
      delete html.dataset.wiki
    }
  }, [])

  const description = stop.travel
    ? t(stop.travel)[0]!
    : `${t(stop.body)} · ${t(stop.title)} — ${t(siteConfig.tagline)}. ${t(DEFAULT_DESCRIPTION)}`

  useHead({
    title: `${t(stop.body)} — ${t(w.name)} — ${SITE_NAME}`,
    description,
    path: `/wiki/${id}`,
  })

  if (!valid) return <Navigate to={`/wiki/${START_STOP}`} replace />

  const prev = stopById[neighbour(id, -1)]
  const next = stopById[neighbour(id, 1)]

  return (
    <div className="wiki" data-body={id}>
      <div className="wiki__horizon" aria-hidden="true" key={id}>
        {/* Same file as the article photo: one download, reused from the cache. */}
        <img
          className="wiki__planet"
          src={`/wiki/${WIKI_POSTER[id]}.webp`}
          alt=""
          width={1280}
          height={720}
          decoding="async"
        />
        <span className="wiki__ground" />
      </div>
      <div className="wiki__shade" aria-hidden="true" />
      <TopVeil />

      <TopBar place="wiki" />

      <div className="wiki__layout">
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

        <main className="wiki__article" key={id}>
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

          <div className="wiki__lede">
            <figure className="wiki__figure">
              <img
                className="wiki__photo"
                src={`/wiki/${WIKI_POSTER[id]}.webp`}
                alt={t(w.photoAlt)(t(stop.body))}
                width={1280}
                height={720}
                decoding="async"
                fetchPriority="high"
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

          <StopBody stop={stop} />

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
        </main>
      </div>

      <WikiProgress title={t(stop.body)} watch={id} />
    </div>
  )
}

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
        <MapIcon size={16} />
        <span>{t(w.openMap)}</span>
      </Link>
    </div>
  )
}

function StopLead({ stop }: { stop: Stop }) {
  const { t } = useLocale()
  if (stop.kind === 'home') return <p className="wiki__lead">{t(s.homeLead)}</p>
  if (stop.kind === 'blog') return <p className="wiki__lead">{t(s.blogLead)}</p>
  if (stop.kind === 'roadmap') return <p className="wiki__lead">{t(s.roadmapSoon)}</p>
  if (stop.kind === 'contact') return <p className="wiki__lead">{t(siteConfig.tagline)}</p>
  const orgs = stopOrgs(stop)
  if (orgs[0]) return <p className="wiki__lead">{t(orgs[0].purpose)}</p>
  return null
}

function StopBody({ stop }: { stop: Stop }) {
  const { t } = useLocale()

  if (stop.kind === 'home') {
    return (
      <section className="wiki__section">
        <h2 className="wiki__h2">{t(w.homeTitle)}</h2>
        <p className="wiki__p">{t(DEFAULT_DESCRIPTION)}</p>
        <p className="wiki__actions">
          <Link to={`/wiki/${START_STOP}`} className="btn btn--primary glass">
            {t(s.goToStart)}
          </Link>
          <Link to="/" className="btn glass">
            <MapIcon size={16} />
            {t(w.openMap)}
          </Link>
        </p>
      </section>
    )
  }

  if (stop.kind === 'blog') {
    return (
      <section className="wiki__section">
        <h2 className="wiki__h2">{t(w.blogTitle)}</h2>
        <p className="wiki__p">{t(DEFAULT_DESCRIPTION)}</p>
        <p className="wiki__actions">
          <Link to="/blog" className="btn btn--primary glass">
            {t(s.openBlog)}
          </Link>
        </p>
      </section>
    )
  }

  if (stop.kind === 'roadmap') {
    return (
      <section className="wiki__section">
        <h2 className="wiki__h2">{t(w.roadmapTitle)}</h2>
        <p className="wiki__p">{t(s.roadmapSoon)}</p>
        <p className="wiki__actions">
          <Link to="/timeline" className="btn glass">
            {t(w.openTimeline)}
          </Link>
        </p>
      </section>
    )
  }

  if (stop.kind === 'contact') {
    return (
      <section className="wiki__section">
        <h2 className="wiki__h2">{t(w.contactTitle)}</h2>
        <p className="wiki__p">
          <a className="wiki__link" href={`mailto:${siteConfig.email}`}>
            {siteConfig.email}
          </a>
        </p>
        <ul className="wiki__links glass">
          {socialLinks.map((l) => (
            <li key={l.label}>
              <a href={l.url} target="_blank" rel="noopener noreferrer">
                <span>{l.label}</span>
                <ExternalIcon size={16} />
              </a>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  return (
    <>
      {stopOrgs(stop).length > 0 && (
        <section className="wiki__section">
          <h2 className="wiki__h2">{t(w.orgsTitle)}</h2>
          <div className="wiki__orgs">
            {stopOrgs(stop).map((o) => (
              <p key={o.id} className="wiki__p">
                <a className="wiki__link" href={o.url} target="_blank" rel="noopener noreferrer">
                  {o.name}
                </a>
                . {t(o.purpose)}
              </p>
            ))}
          </div>
        </section>
      )}

      <section className="wiki__section">
        <h2 className="wiki__h2">{t(w.projectsTitle)}</h2>
        <div className="wiki__projects">
          {stopProjects(stop).map((p) => (
            <ProjectEntry key={p.id} project={p} paused={stop.status === 'paused'} />
          ))}
        </div>
      </section>

      {stop.moons && (
        <section className="wiki__section">
          <h2 className="wiki__h2">{t(w.moonsTitle)}</h2>
          <ul className="wiki__moons">
            {stop.moons.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function ProjectEntry({ project, paused }: { project: Project; paused: boolean }) {
  const { t } = useLocale()
  const story = t(project.story)
  const status = paused ? t(s.paused) : t(statusLabels[project.status])
  return (
    <article className="wiki__project" id={`proyecto-${project.id}`}>
      <header className="wiki__project-head">
        <h3 className="wiki__h3">{project.title}</h3>
        <span className="status" data-status={paused ? 'archived' : project.status}>
          {status}
        </span>
      </header>
      <p className="wiki__p wiki__p--lead">{t(project.description)}</p>
      <dl className="wiki__meta">
        <div>
          <dt>{t(w.dateStart)}</dt>
          <dd className="tabular">{project.started}</dd>
        </div>
        <div>
          <dt>{t(w.role)}</dt>
          <dd>{t(project.role)}</dd>
        </div>
        <div>
          <dt>{t(w.stack)}</dt>
          <dd>{project.stack.join(' · ')}</dd>
        </div>
      </dl>
      {story.map((para) => (
        <p key={para} className="wiki__p">
          {para}
        </p>
      ))}
      {project.milestones.length > 0 && (
        <div className="wiki__milestones-wrap">
          <h4 className="wiki__h4">{t(w.milestonesTitle)}</h4>
          <ol className="wiki__milestones glass">
            {project.milestones.map((m) => (
              <li key={`${m.when}-${t(m.title)}`}>
                <span className="wiki__when tabular">{m.when}</span>
                <span className="wiki__milestone-body">
                  <strong>{t(m.title)}</strong> {t(m.detail)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="wiki__actions">
        <a className="btn glass" href={project.url} target="_blank" rel="noopener noreferrer">
          <span>{t(w.visit)(project.title)}</span>
          <ExternalIcon size={16} />
        </a>
      </p>
    </article>
  )
}
