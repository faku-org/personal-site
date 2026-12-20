import { Link } from 'react-router-dom'
import { siteConfig, socialLinks, type Project } from '../config'
import { statusLabels } from '../i18n/strings'
import { useLocale } from '../i18n/useLocale'
import { DEFAULT_DESCRIPTION } from '../seo/site'
import { ExternalIcon, MapIcon } from '../space/icons'
import { s } from '../space/strings'
import { START_STOP, stopOrgs, stopProjects, type Stop } from '../space/stops'
import { ICON_SMALL } from '../ui/iconSizes'
import { w } from './wikiStrings'

/* ─── Kind bodies ─── */

function HomeBody() {
  const { t } = useLocale()
  return (
    <section className="wiki__section">
      <h2 className="wiki__h2">{t(w.homeTitle)}</h2>
      <p className="wiki__p">{t(DEFAULT_DESCRIPTION)}</p>
      <p className="wiki__actions">
        <Link to={`/wiki/${START_STOP}`} className="btn btn--primary glass">
          {t(s.goToStart)}
        </Link>
        <Link to="/" className="btn glass">
          <MapIcon size={ICON_SMALL} />
          {t(w.openMap)}
        </Link>
      </p>
    </section>
  )
}

function BlogBody() {
  const { t } = useLocale()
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

function RoadmapBody() {
  const { t } = useLocale()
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

function ContactBody() {
  const { t } = useLocale()
  return (
    <section className="wiki__section" id="contact">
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
              <ExternalIcon size={ICON_SMALL} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function OrgsSection({ stop }: { stop: Stop }) {
  const { t } = useLocale()
  const list = stopOrgs(stop)
  if (list.length === 0) return null
  return (
    <section className="wiki__section">
      <h2 className="wiki__h2">{t(w.orgsTitle)}</h2>
      <div className="wiki__orgs">
        {list.map((o) => (
          <p key={o.id} className="wiki__p">
            <a className="wiki__link" href={o.url} target="_blank" rel="noopener noreferrer">
              {o.name}
            </a>
            . {t(o.purpose)}
          </p>
        ))}
      </div>
    </section>
  )
}

function MoonsSection({ moons }: { moons: readonly string[] }) {
  const { t } = useLocale()
  return (
    <section className="wiki__section">
      <h2 className="wiki__h2">{t(w.moonsTitle)}</h2>
      <ul className="wiki__moons">
        {moons.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </section>
  )
}

function PlanetBody({ stop }: { stop: Stop }) {
  const { t } = useLocale()
  return (
    <>
      <OrgsSection stop={stop} />
      <section className="wiki__section">
        <h2 className="wiki__h2">{t(w.projectsTitle)}</h2>
        <div className="wiki__projects">
          {stopProjects(stop).map((p) => (
            <ProjectEntry key={p.id} project={p} paused={stop.status === 'paused'} />
          ))}
        </div>
      </section>
      {stop.moons && <MoonsSection moons={stop.moons} />}
    </>
  )
}

export function StopBody({ stop }: { stop: Stop }) {
  if (stop.kind === 'home') {
    return (
      <>
        <HomeBody />
        <ContactBody />
      </>
    )
  }
  if (stop.kind === 'blog') return <BlogBody />
  if (stop.kind === 'roadmap') return <RoadmapBody />
  return <PlanetBody stop={stop} />
}

/* ─── Project entry ─── */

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
          <ExternalIcon size={ICON_SMALL} />
        </a>
      </p>
    </article>
  )
}
