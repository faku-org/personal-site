import { useEffect, useRef, useState, type Ref } from 'react'
import { Link } from 'react-router-dom'
import type { BodyId } from '@site/scene/api'
import { siteConfig, socialLinks, type Project } from '../config'
import { statusLabels } from '../i18n/strings'
import { getSunTab, setSunTab, type SunTab } from './entry'
import { useLocale } from '../i18n/useLocale'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  ExternalIcon,
  MailIcon,
} from './icons'
import { neighbour, START_STOP, stopById, stopOrgs, stopProjects, type Stop } from './stops'
import type { L } from '../i18n/types'
import { s } from './strings'
import { ICON_MD, ICON_SM } from './icon'

interface PlanetPanelProps {
  ref?: Ref<HTMLElement>
  stop: Stop
  open: boolean
  onClose: () => void
  onTravel: (to: BodyId) => void
}

/**
 * The docked panel of a stop (house `Dock`): right side on desktop, bottom sheet on the phone.
 * One topic per view: the stop's project list, or one project. External links are secondary.
 */
export default function PlanetPanel({ ref, stop, open, onClose, onTravel }: PlanetPanelProps) {
  const { t } = useLocale()
  // The open project belongs to its stop: changing stop shows that stop's list again.
  const [opened, setOpened] = useState<{ stop: BodyId; id: string } | null>(null)
  const [tab, setTabState] = useState<SunTab>(getSunTab)
  const setTab = (next: SunTab) => {
    setSunTab(next)
    setTabState(next)
  }
  const projectId = opened?.stop === stop.id ? opened.id : null
  const setProjectId = (id: string | null) => setOpened(id ? { stop: stop.id, id } : null)
  const heading = useRef<HTMLHeadingElement>(null)
  const inContact = stop.kind === 'home' && tab === 'contact'

  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true })
  }, [open, stop.id, projectId, inContact])

  const project = projectId ? stopProjects(stop).find((p) => p.id === projectId) : undefined
  const prev = stopById[neighbour(stop.id, -1)]
  const next = stopById[neighbour(stop.id, 1)]

  return (
    <aside
      ref={ref}
      className="panel"
      hidden={!open}
      aria-labelledby="panel-title"
      data-kind={stop.kind}
    >
      <PanelHeader prev={prev} next={next} onClose={onClose} onTravel={onTravel} />

      <div className="panel__body" key={`${stop.id}-${projectId ?? ''}-${inContact}`}>
        {project ? (
          <ProjectView project={project} onBack={() => setProjectId(null)} headingRef={heading} />
        ) : (
          <>
            <p className="panel__body-name">{t(stop.body)}</p>
            <h2 id="panel-title" className="panel__title" ref={heading} tabIndex={-1}>
              {inContact ? t(s.tabContact) : t(stop.title)}
            </h2>
            {stop.kind === 'home' && <SunTabs tab={tab} onTab={setTab} />}
            <StopContent
              stop={stop}
              contact={inContact}
              onOpen={setProjectId}
              onTravel={onTravel}
            />
          </>
        )}
      </div>
    </aside>
  )
}

function PanelHeader({
  prev,
  next,
  onClose,
  onTravel,
}: {
  prev: Stop
  next: Stop
  onClose: () => void
  onTravel: (to: BodyId) => void
}) {
  const { t } = useLocale()
  return (
    <header className="panel__head">
      <div className="panel__nav">
        <button
          type="button"
          className="btn btn--quiet btn--icon glass"
          onClick={() => onTravel(prev.id)}
          aria-label={`${t(s.prevStop)}: ${t(prev.body)}`}
        >
          <ChevronLeftIcon />
        </button>
        <button
          type="button"
          className="btn btn--quiet btn--icon glass"
          onClick={() => onTravel(next.id)}
          aria-label={`${t(s.nextStop)}: ${t(next.body)}`}
        >
          <ChevronRightIcon />
        </button>
      </div>
      <button
        type="button"
        className="btn btn--quiet btn--icon glass"
        onClick={onClose}
        aria-label={t(s.panelClose)}
      >
        <CloseIcon />
      </button>
    </header>
  )
}

function HomeStop({ onTravel }: { onTravel: (to: BodyId) => void }) {
  const { t } = useLocale()
  return (
    <>
      <p className="panel__lead">{t(s.homeLead)}</p>
      <p className="panel__text">{t(siteConfig.tagline).split('|').join(' · ')}</p>
      <button type="button" className="btn btn--primary glass" onClick={() => onTravel(START_STOP)}>
        <span>{t(s.goToStart)}</span>
        <ArrowRightIcon size={ICON_MD} />
      </button>
    </>
  )
}

function BlogStop() {
  const { t } = useLocale()
  return (
    <>
      <p className="panel__lead">{t(s.blogLead)}</p>
      <Link to="/blog" className="btn btn--primary glass">
        <span>{t(s.openBlog)}</span>
        <ArrowRightIcon size={ICON_MD} />
      </Link>
    </>
  )
}

function RoadmapStop() {
  const { t } = useLocale()
  return (
    <>
      <p className="panel__soon">{t(s.roadmapSoon)}</p>
      <Link to="/timeline" className="btn glass">
        <span>{t(s.openTimeline)}</span>
        <ArrowRightIcon size={ICON_MD} />
      </Link>
    </>
  )
}

/** The Sun's two sections (Home, Contact): one at a time, so the panel never grows into a scroll. */
function SunTabs({ tab, onTab }: { tab: SunTab; onTab: (tab: SunTab) => void }) {
  const { t } = useLocale()
  const tabs: [SunTab, L][] = [
    ['home', s.tabHome],
    ['contact', s.tabContact],
  ]
  return (
    <div className="tabs-row panel__tabs" role="tablist" aria-label={t(s.sunSections)}>
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          className="menu-item"
          aria-selected={tab === id}
          onClick={() => onTab(id)}
        >
          {t(label)}
        </button>
      ))}
    </div>
  )
}

function ContactStop() {
  const { t } = useLocale()
  return (
    <>
      <p className="panel__lead">{t(s.contactLead)}</p>
      <a className="btn btn--primary glass" href={`mailto:${siteConfig.email}`}>
        <MailIcon size={ICON_MD} />
        <span>{siteConfig.email}</span>
      </a>
      <ul className="panel__links glass">
        {socialLinks.map((l) => (
          <li key={l.label}>
            <a className="panel__link" href={l.url} target="_blank" rel="noopener noreferrer">
              <span>{l.label}</span>
              <ExternalIcon size={ICON_SM} />
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}

function ProjectsStop({ stop, onOpen }: { stop: Stop; onOpen: (id: string) => void }) {
  const { t } = useLocale()
  const list = stopProjects(stop)
  return (
    <>
      {stopOrgs(stop).map((o) => (
        <p key={o.id} className="panel__text">
          <strong>{o.name}.</strong> {t(o.purpose)}
        </p>
      ))}
      <p className="panel__count">{t(s.projectsCount)(list.length)}</p>
      <ul className="panel__cards glass">
        {list.map((p) => (
          <li key={p.id}>
            <button type="button" className="card glass" onClick={() => onOpen(p.id)}>
              <span className="card__row">
                <span className="card__title">{p.title}</span>
                <span className="status card__status" data-status={stop.status ?? p.status}>
                  {stop.status === 'paused' ? t(s.paused) : t(statusLabels[p.status])}
                </span>
              </span>
              <span className="card__text">{t(p.description)}</span>
            </button>
          </li>
        ))}
      </ul>
      {stop.moons && (
        <>
          <h3 className="panel__sub">{t(s.moons)}</h3>
          <ul className="panel__moons">
            {stop.moons.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function StopContent({ stop, contact, onOpen, onTravel }: StopContentProps) {
  if (stop.kind === 'home') return contact ? <ContactStop /> : <HomeStop onTravel={onTravel} />
  if (stop.kind === 'blog') return <BlogStop />
  if (stop.kind === 'roadmap') return <RoadmapStop />
  return <ProjectsStop stop={stop} onOpen={onOpen} />
}

interface StopContentProps {
  stop: Stop
  /** The Sun's Contact section is the one shown. */
  contact: boolean
  onOpen: (id: string) => void
  onTravel: (to: BodyId) => void
}

function ProjectView({
  project,
  onBack,
  headingRef,
}: {
  project: Project
  onBack: () => void
  headingRef: Ref<HTMLHeadingElement>
}) {
  const { t } = useLocale()
  const story = t(project.story)
  return (
    <>
      <button type="button" className="btn btn--quiet btn--small glass" onClick={onBack}>
        <ArrowLeftIcon size={ICON_SM} />
        <span>{t(s.panelBack)}</span>
      </button>
      <h2 id="panel-title" className="panel__title" ref={headingRef} tabIndex={-1}>
        {project.title}
      </h2>
      <p className="panel__lead">{t(project.description)}</p>
      <dl className="panel__facts glass">
        <div>
          <dt>{t(s.role)}</dt>
          <dd>{t(project.role)}</dd>
        </div>
        <div>
          <dt>{t(s.stack)}</dt>
          <dd>{project.stack.join(' · ')}</dd>
        </div>
      </dl>
      {story[0] && <p className="panel__text">{story[0]}</p>}
      <a className="btn glass" href={project.url} target="_blank" rel="noopener noreferrer">
        <span>{t(s.visit)(project.title)}</span>
        <ExternalIcon size={ICON_SM} />
      </a>
    </>
  )
}
