import { useCallback, useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { background, eras, orgById, projects, siteConfig, socialLinks } from '../config'
import type { Era, EraId, Project } from '../config'
import { statusLabels, ui } from '../i18n/strings'
import type { L } from '../i18n/types'
import { useLocale } from '../i18n/useLocale'
import { GitHubIcon, InstagramIcon, LinkedInIcon, XIcon } from '../icons'
import { ArrowRightIcon, MailIcon } from '../space/icons'
import { s as spaceStrings } from '../space/strings'
import { ICON_DEFAULT, ICON_SMALL } from '../ui/iconSizes'
import Orgs from './Orgs'
import ProjectDock from './ProjectDock'
import Story from './Story'
import './tl.css'

type SectionId = 'background' | 'orgs' | EraId | 'contact'

interface SectionDef {
  id: SectionId
  label: L
  /** Shown beside the label in the index (the era's years). */
  meta?: string
}

const byEra = (id: EraId) =>
  projects.filter((p) => p.era === id).sort((a, b) => a.started.localeCompare(b.started))

const liveEras = eras.filter((e) => byEra(e.id).length > 0)

const GROUPS: readonly { label: L; items: readonly SectionDef[] }[] = [
  {
    label: ui.backgroundLabel,
    items: [
      { id: 'background', label: background.heading },
      { id: 'orgs', label: ui.orgsLabel },
    ],
  },
  {
    label: ui.timelineLabel,
    items: liveEras.map((e) => ({ id: e.id, label: e.label, meta: e.range })),
  },
  { label: ui.contactLabel, items: [{ id: 'contact', label: ui.contactLabel }] },
]

const ORDER: readonly SectionId[] = GROUPS.flatMap((g) => g.items.map((i) => i.id))
const isSection = (v: string): v is SectionId => (ORDER as readonly string[]).includes(v)

const ARROW_KEYS = new Set(['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'])

function nextSection(current: SectionId, key: string): SectionId | null {
  if (!ARROW_KEYS.has(key)) return null
  const n = ORDER.length
  if (key === 'Home') return ORDER[0]!
  if (key === 'End') return ORDER[n - 1]!
  const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1
  const i = ORDER.indexOf(current)
  return ORDER[(i + step + n) % n]!
}

const brandIcons: Record<string, () => React.JSX.Element> = {
  GitHub: GitHubIcon,
  LinkedIn: LinkedInIcon,
  X: XIcon,
  Instagram: InstagramIcon,
}

/* ─── Index ─── */

function TimelineIndex({
  section,
  ids,
  onGo,
}: {
  section: SectionId
  ids: string
  onGo: (id: SectionId, focus?: boolean) => void
}) {
  const { t } = useLocale()
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = nextSection(section, e.key)
    if (!target) return
    e.preventDefault()
    onGo(target, true)
  }

  return (
    <aside className="tl__index">
      <h1 className="tl__title">{t(spaceStrings.timeline)}</h1>
      <div
        className="tl__menu"
        role="tablist"
        aria-label={t(ui.timelineSections)}
        aria-orientation="vertical"
        onKeyDown={onKey}
      >
        {GROUPS.map((g) => (
          <div key={t(g.label)} className="tl__group" role="presentation">
            {g.items.length > 1 && (
              <p className="menu-group" role="presentation">
                {t(g.label)}
              </p>
            )}
            {g.items.map((item) => (
              <button
                key={item.id}
                id={`${ids}-tab-${item.id}`}
                type="button"
                role="tab"
                className="menu-item"
                aria-selected={section === item.id}
                aria-controls={`${ids}-panel`}
                tabIndex={section === item.id ? 0 : -1}
                onClick={() => onGo(item.id)}
              >
                <span className="tl__item-label">{t(item.label)}</span>
                {item.meta && <span className="tl__item-meta tabular">{item.meta}</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
    </aside>
  )
}

/* ─── Page ─── */

/**
 * The timeline as sections, never one long scroll: a left index (desktop) or tabs along the top
 * (phone), one section at a time, kept in the URL hash so a section can be shared. A project opens in a
 * dock on the right.
 */
export default function TimelinePage() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const ids = useId()
  const fromHash = hash.replace(/^#/, '')
  const section: SectionId = isSection(fromHash) ? fromHash : 'background'
  const [active, setActive] = useState<Project | null>(null)

  const go = useCallback(
    (id: SectionId, focus = false) => {
      navigate({ hash: id === 'background' ? '' : id }, { replace: true })
      if (focus) document.getElementById(`${ids}-tab-${id}`)?.focus()
    },
    [navigate, ids],
  )

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [section])

  return (
    <div className="tl">
      <TimelineIndex section={section} ids={ids} onGo={go} />

      <section
        id={`${ids}-panel`}
        className="tl__section section-in"
        role="tabpanel"
        aria-labelledby={`${ids}-tab-${section}`}
        key={section}
      >
        {section === 'background' && <Story />}
        {section === 'orgs' && <Orgs />}
        {section === 'contact' && <Contact />}
        {liveEras.map(
          (era) => section === era.id && <EraSection key={era.id} era={era} onOpen={setActive} />,
        )}
        <SectionNext current={section} onGo={go} />
      </section>

      <ProjectDock project={active} onClose={() => setActive(null)} />
    </div>
  )
}

/* ─── Sections ─── */

/** An era with more projects than this gets a filter by organisation above the list. */
const FILTER_FROM = 6

function EraSection({ era, onOpen }: { era: Era; onOpen: (p: Project) => void }) {
  const { t } = useLocale()
  const all = byEra(era.id)
  const [org, setOrg] = useState<string | null>(null)
  const orgs = [...new Set(all.map((p) => p.org))]
  const filterable = all.length >= FILTER_FROM && orgs.length > 1
  const items = filterable && org ? all.filter((p) => p.org === org) : all
  return (
    <>
      <header className="tl__head">
        <p className="tl__eyebrow tabular">{era.range}</p>
        <h2 className="tl__heading">{t(era.label)}</h2>
        <p className="tl__blurb">{t(era.blurb)}</p>
        <p className="tl__count tabular" aria-live="polite">
          {t(ui.projectCount)(items.length)}
        </p>
      </header>
      {filterable && (
        <div className="tl__filter" role="group" aria-label={t(ui.orgsLabel)}>
          <button
            type="button"
            className="tag"
            aria-pressed={org === null}
            onClick={() => setOrg(null)}
          >
            {t(ui.blogDateAll)}
          </button>
          {orgs.map((id) => (
            <button
              key={id}
              type="button"
              className="tag"
              aria-pressed={org === id}
              onClick={() => setOrg(org === id ? null : id)}
            >
              {orgById[id].name}
            </button>
          ))}
        </div>
      )}
      <ol className="tl__projects glass">
        {items.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className="tl-row glass"
              onClick={() => onOpen(p)}
              aria-haspopup="dialog"
            >
              <span className="tl-row__year tabular">{p.started.slice(0, 4)}</span>
              <span className="tl-row__main">
                <span className="tl-row__title">{p.title}</span>
                <span className="tl-row__desc">{t(p.description)}</span>
              </span>
              <span className="tl-row__side">
                <span className="status" data-status={p.status}>
                  {t(statusLabels[p.status])}
                </span>
                <span className="tl-row__org">{orgById[p.org].name}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}

function Contact() {
  const { t } = useLocale()
  const [first, second] = t(ui.footerHeading)
  return (
    <>
      <header className="tl__head">
        <h2 className="tl__heading tl__heading--big">
          {first}
          <br />
          {second}
        </h2>
      </header>
      <a className="btn btn--primary glass tl__mail" href={`mailto:${siteConfig.email}`}>
        <MailIcon size={ICON_DEFAULT} />
        <span>{siteConfig.email}</span>
      </a>
      <nav className="tl__socials" aria-label={t(ui.socialNav)}>
        {socialLinks.map((l) => {
          const Icon = brandIcons[l.label]
          return (
            <a
              key={l.label}
              className="btn btn--quiet glass"
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {Icon && (
                <span className="inline-flex" aria-hidden="true">
                  <Icon />
                </span>
              )}
              <span>{l.label}</span>
            </a>
          )
        })}
      </nav>
      <p className="tl__copy">
        &copy; {new Date().getFullYear()} {siteConfig.name}
      </p>
    </>
  )
}

/** The way on: the next section, at the end of each one. */
function SectionNext({ current, onGo }: { current: SectionId; onGo: (id: SectionId) => void }) {
  const { t } = useLocale()
  const i = ORDER.indexOf(current)
  const next = ORDER[i + 1]
  if (!next) return null
  const def = GROUPS.flatMap((g) => g.items).find((x) => x.id === next)!
  return (
    <div className="tl__next">
      <button type="button" className="btn btn--quiet glass" onClick={() => onGo(next)}>
        <span>{t(def.label)}</span>
        <ArrowRightIcon size={ICON_SMALL} />
      </button>
    </div>
  )
}
